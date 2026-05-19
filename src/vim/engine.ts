// The keystroke dispatcher. Every captured key (normal/visual/replace mode)
// arrives here via onEditorKeyDown. The event carries the buffer `value` and
// caret `pos` at press time, so motion math needs zero host reads — only the
// resulting edit/caret/selection write goes back over the bridge.
//
// Handlers are serialized through a tail promise: edits are async (updateBlock
// round-trips) and a held key must not interleave a stale buffer.
import * as api from './api'
import type { EditorKeyEvent } from './api'
import { useVimStore } from './state'
import {
  clamp,
  findChar,
  firstNonBlank,
  lineEnd,
  lineEndExclusive,
  lineStart,
  resolveMotionRange,
  resolveTextObject,
  wordBackward,
  wordBackwardW,
  wordEnd,
  wordEndW,
  wordForward,
  wordForwardW,
} from './motions'
import {
  applyCaseOperator,
  applyOperator,
  deleteCharUnderCursor,
  paste,
  replaceChar,
  replaceTypeChar,
  toggleCase,
} from './operators'
import { enterInsert, enterNormal, enterVisual } from './transitions'

const OPERATORS = new Set(['d', 'c', 'y'])
const CASE_OPS = new Set(['gu', 'gU', 'g~'])

let tail: Promise<void> = Promise.resolve()

export function handleKey(e: EditorKeyEvent): void {
  tail = tail.then(() => process(e)).catch((err) => console.error(err))
}

async function applyMotionCursor(
  content: string,
  target: number,
  visual: boolean,
  anchor: number
): Promise<void> {
  const t = clamp(content, target)
  if (visual) {
    await api.setSelection(Math.min(anchor, t), Math.max(anchor, t))
  } else {
    await api.setCursor(t)
  }
}

// Move by visual line within a (possibly multi-line) block, keeping column.
function lineMove(content: string, pos: number, dir: 1 | -1): number {
  const ls = lineStart(content, pos)
  const col = pos - ls
  if (dir > 0) {
    const nextStart = lineEndExclusive(content, pos) + 1
    if (nextStart > content.length) return pos
    const nextEnd = lineEndExclusive(content, nextStart)
    return Math.min(nextStart + col, nextEnd)
  }
  if (ls === 0) return pos
  const prevEnd = ls - 1
  const prevStart = lineStart(content, prevEnd)
  return Math.min(prevStart + col, prevEnd)
}

// Plain normal/visual motion keys -> absolute caret target, or null.
function motionTarget(
  content: string,
  pos: number,
  key: string,
  count: number
): number | null {
  switch (key) {
    case 'h':
    case 'ArrowLeft':
      return Math.max(lineStart(content, pos), pos - count)
    case 'l':
    case 'ArrowRight':
      return Math.min(lineEnd(content, pos), pos + count)
    case 'j':
    case 'ArrowDown': {
      let p = pos
      for (let i = 0; i < count; i++) p = lineMove(content, p, 1)
      return p
    }
    case 'k':
    case 'ArrowUp': {
      let p = pos
      for (let i = 0; i < count; i++) p = lineMove(content, p, -1)
      return p
    }
    case 'w':
      return wordForward(content, pos, count)
    case 'b':
      return wordBackward(content, pos, count)
    case 'e':
      return wordEnd(content, pos, count)
    case 'W':
      return wordForwardW(content, pos, count)
    case 'B':
      return wordBackwardW(content, pos, count)
    case 'E':
      return wordEndW(content, pos, count)
    case '0':
      return lineStart(content, pos)
    case '^':
      return firstNonBlank(content, pos)
    case '$':
      return lineEnd(content, pos)
    case 'G':
      return Math.max(0, content.length - 1)
    default:
      return null
  }
}

async function replayLastChange(): Promise<void> {
  const s = useVimStore()
  if (!s.lastChange || !s.lastChange.length) return
  const keys = s.lastChange.slice()
  s.setReplaying(true)
  try {
    for (const k of keys) {
      const value = await api.getEditingContent()
      const uuid = (await api.getEditingBlockUUID()) ?? ''
      const cpos = await api.getCursor()
      await process({
        mode: 'vim',
        key: k,
        code: '',
        shift: false,
        blockUUID: uuid,
        value,
        pos: cpos,
      })
    }
  } finally {
    s.setReplaying(false)
  }
  if (useVimStore().mode === 'insert') await enterNormal()
}

async function process(e: EditorKeyEvent): Promise<void> {
  const s = useVimStore()
  if (!s.enabled || s.mode === 'insert') return

  const content = e.value ?? ''
  const pos = clamp(content, e.pos ?? 0)
  const uuid = e.blockUUID
  // User remap (settings) for normal/visual/replace; identity in replay so a
  // recorded canonical key isn't remapped twice.
  let key = e.key
  if (!s.replaying && s.keymap && s.keymap[key]) key = s.keymap[key]
  s.recordKey(key)
  const visual = s.isVisual
  const anchor = s.visualAnchor

  // --- R replace sub-mode ---
  if (s.mode === 'replace') {
    if (key === 'Escape') {
      await enterNormal({ clampLeft: true })
    } else if (key === 'Backspace' || key === 'ArrowLeft') {
      await api.setCursor(Math.max(0, pos - 1))
    } else if (key === 'ArrowRight') {
      await api.setCursor(Math.min(content.length, pos + 1))
    } else if (key.length === 1) {
      await replaceTypeChar(uuid, content, pos, key)
    }
    return
  }

  // --- Escape: visual -> normal, else clear pending ---
  if (key === 'Escape') {
    if (visual) {
      await api.setCursor(pos)
      await enterNormal()
    } else {
      s.resetPending()
    }
    return
  }

  // --- register select: "x ---
  if (s.awaitingRegister) {
    s.setAwaitingRegister(false)
    if (key.length === 1) s.setPendingRegister(key)
    return
  }
  if (key === '"' && !s.pendingOperator) {
    s.setAwaitingRegister(true)
    return
  }

  // --- single-char operands: r<char>, f/F/t/T<char> ---
  if (s.awaitingChar) {
    const kind = s.awaitingChar
    s.setAwaitingChar(null)
    if (!key || key.length !== 1) {
      s.resetPending()
      return
    }
    if (kind === 'r') {
      await replaceChar(uuid, content, pos, key)
      s.resetPending()
      return
    }
    const cnt = s.effectiveCount
    const target = findChar(content, pos, kind, key, cnt)
    s.setLastFind(kind, key)
    if (target != null) {
      if (s.pendingOperator) {
        const op = s.pendingOperator
        const lo = Math.min(pos, target)
        const hi =
          Math.max(pos, target) + (kind === 'f' || kind === 'F' ? 1 : 0)
        const r = { start: lo, end: hi, linewise: false }
        if (CASE_OPS.has(op)) await applyCaseOperator(op, uuid, content, r)
        else await applyOperator(op, uuid, content, r)
      } else {
        await applyMotionCursor(content, target, visual, anchor)
      }
    }
    s.resetPending()
    return
  }

  // --- text object completion: <op> i|a <target> ---
  if (s.pendingOperator && s.pendingTextObject) {
    const kind = s.pendingTextObject + key
    const op = s.pendingOperator
    const range = resolveTextObject(content, pos, kind)
    if (range) {
      if (CASE_OPS.has(op)) await applyCaseOperator(op, uuid, content, range)
      else await applyOperator(op, uuid, content, range)
    }
    s.resetPending()
    return
  }

  // --- `g` prefix: gg / gu / gU / g~ ---
  if (s.gPending) {
    s.setGPending(false)
    if (key === 'g') {
      await applyMotionCursor(content, 0, visual, anchor)
      s.resetPending()
    } else if (key === 'u') s.setOperator('gu')
    else if (key === 'U') s.setOperator('gU')
    else if (key === '~') s.setOperator('g~')
    else s.resetPending()
    return
  }
  if (key === 'g' && !s.pendingOperator) {
    s.setGPending(true)
    return
  }

  // --- count prefix ---
  if (/[0-9]/.test(key) && !(key === '0' && !s.hasExplicitCount)) {
    s.pushCount(key)
    return
  }
  const count = s.effectiveCount

  // --- operator pending: motion / text object / doubled op ---
  if (s.pendingOperator) {
    const op = s.pendingOperator
    const isCase = CASE_OPS.has(op)
    const doubledKey = isCase ? op[1] : op
    if (key === doubledKey) {
      // dd / cc / yy / guu / gUU / g~~ : the whole block is the "line".
      const r = { start: 0, end: content.length, linewise: true }
      if (isCase) await applyCaseOperator(op, uuid, content, r)
      else await applyOperator(op, uuid, content, r)
      s.resetPending()
      return
    }
    if (key === 'i' || key === 'a') {
      s.setPendingTextObject(key)
      return
    }
    if (key === 'f' || key === 'F' || key === 't' || key === 'T') {
      s.setAwaitingChar(key)
      return
    }
    const range = resolveMotionRange(content, pos, key, count)
    if (range) {
      if (isCase) await applyCaseOperator(op, uuid, content, range)
      else await applyOperator(op, uuid, content, range)
    }
    s.resetPending()
    return
  }

  // --- operators start here ---
  if (OPERATORS.has(key)) {
    s.setOperator(key)
    return
  }

  // --- find char / repeats ---
  if (key === 'f' || key === 'F' || key === 't' || key === 'T') {
    s.setAwaitingChar(key)
    return
  }
  if ((key === ';' || key === ',') && s.lastFind) {
    let { op, char } = s.lastFind
    if (key === ',') {
      op = ({ f: 'F', F: 'f', t: 'T', T: 't' } as const)[op]
    }
    const target = findChar(content, pos, op, char, count)
    if (target != null) await applyMotionCursor(content, target, visual, anchor)
    s.resetPending()
    return
  }

  // --- dot-repeat ---
  if (key === '.' && !visual) {
    s.discardRecording()
    await replayLastChange()
    s.resetPending()
    return
  }

  // --- motions ---
  const mt = motionTarget(content, pos, key, count)
  if (mt != null) {
    await applyMotionCursor(content, mt, visual, anchor)
    s.resetPending()
    return
  }

  // --- visual-mode operators on the live selection ---
  if (
    visual &&
    (key === 'd' ||
      key === 'c' ||
      key === 'y' ||
      key === 'x' ||
      key === 'u' ||
      key === 'U' ||
      key === '~')
  ) {
    const sel = await api.getSelection()
    const range = sel
      ? {
          start: sel.start,
          end: sel.end + 1,
          linewise: s.mode === 'visual-line',
        }
      : { start: pos, end: pos + 1, linewise: false }
    if (key === 'u' || key === 'U' || key === '~') {
      await applyCaseOperator(
        key === 'u' ? 'gu' : key === 'U' ? 'gU' : 'g~',
        uuid,
        content,
        range
      )
    } else {
      await applyOperator(key === 'x' ? 'd' : key, uuid, content, range)
    }
    await enterNormal()
    return
  }

  // --- mode entry / standalone edits ---
  switch (key) {
    case 'i':
      await enterInsert()
      return
    case 'a':
      await api.setCursor(Math.min(content.length, pos + 1))
      await enterInsert()
      return
    case 'I':
      await api.setCursor(firstNonBlank(content, pos))
      await enterInsert()
      return
    case 'A':
      await api.setCursor(lineEnd(content, pos) + 1)
      await enterInsert()
      return
    case 'o':
      await api.openNewBlock(true)
      await enterInsert()
      return
    case 'O':
      await api.openNewBlock(false)
      await enterInsert()
      return
    case 'v':
      await enterVisual(false)
      return
    case 'V':
      await enterVisual(true)
      return
    case 'R':
      s.setMode('replace')
      return
    case 'x':
      await deleteCharUnderCursor(uuid, content, pos, count)
      s.resetPending()
      return
    case 'r':
      s.setAwaitingChar('r')
      return
    case '~':
      await toggleCase(uuid, content, pos)
      s.resetPending()
      return
    case 'p':
      await paste(uuid, content, pos, true)
      s.resetPending()
      return
    case 'P':
      await paste(uuid, content, pos, false)
      s.resetPending()
      return
    case 'u':
      await api.invokeEditorCommand('logseq.editor/undo')
      s.resetPending()
      return
    case 'D':
      await applyOperator('d', uuid, content, {
        start: pos,
        end: lineEnd(content, pos) + 1,
        linewise: false,
      })
      s.resetPending()
      return
    case 'C':
      await applyOperator('c', uuid, content, {
        start: pos,
        end: lineEnd(content, pos) + 1,
        linewise: false,
      })
      s.resetPending()
      return
    case 's':
      await deleteCharUnderCursor(uuid, content, pos, count)
      await enterInsert()
      return
    default:
      // Unmapped bare key: swallow (already vetoed by core) and clear any
      // half-typed count so it can't leak into the next command.
      s.resetPending()
      return
  }
}
