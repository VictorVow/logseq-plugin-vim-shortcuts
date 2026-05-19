// The keystroke dispatcher. Every captured key (normal/visual mode) arrives
// here via onEditorKeyDown. The event already carries the buffer `value` and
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
  lineStart,
  resolveMotionRange,
  resolveTextObject,
  wordBackward,
  wordEnd,
  wordForward,
} from './motions'
import {
  applyOperator,
  deleteCharUnderCursor,
  paste,
  replaceChar,
  toggleCase,
} from './operators'
import { enterInsert, enterNormal, enterVisual } from './transitions'

const OPERATORS = new Set(['d', 'c', 'y'])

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
    case 'w':
      return wordForward(content, pos, count)
    case 'b':
      return wordBackward(content, pos, count)
    case 'e':
      return wordEnd(content, pos, count)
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

async function process(e: EditorKeyEvent): Promise<void> {
  const s = useVimStore()
  if (s.mode === 'insert') return

  const content = e.value ?? ''
  const pos = clamp(content, e.pos ?? 0)
  const uuid = e.blockUUID
  const key = e.key
  const visual = s.isVisual
  const anchor = s.visualAnchor

  // --- Escape: de-escalate visual -> normal, else clear pending ---
  if (key === 'Escape') {
    if (visual) {
      await api.setCursor(pos)
      await enterNormal()
    } else {
      s.resetPending()
    }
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
    // find char (f/F/t/T)
    const count = s.effectiveCount
    const target = findChar(content, pos, kind, key, count)
    s.setLastFind(kind, key)
    if (target != null) {
      if (s.pendingOperator) {
        const op = s.pendingOperator
        const lo = Math.min(pos, target)
        const hi = Math.max(pos, target) + (kind === 'f' || kind === 'F' ? 1 : 0)
        await applyOperator(op, uuid, content, { start: lo, end: hi, linewise: false })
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
    if (range) await applyOperator(op, uuid, content, range)
    s.resetPending()
    return
  }

  // --- `g` prefix (gg) ---
  if (key === 'g' && !s.pendingOperator) {
    if (s.gPending) {
      s.setGPending(false)
      await applyMotionCursor(content, 0, visual, anchor)
    } else {
      s.setGPending(true)
    }
    return
  }
  s.setGPending(false)

  // --- count prefix ---
  if (/[0-9]/.test(key) && !(key === '0' && !s.hasExplicitCount)) {
    s.pushCount(key)
    return
  }
  const count = s.effectiveCount

  // --- operator pending: expect a motion / text object / doubled op ---
  if (s.pendingOperator) {
    const op = s.pendingOperator
    if (key === op) {
      // dd / cc / yy : the whole block is the "line".
      await applyOperator(op, uuid, content, {
        start: 0,
        end: content.length,
        linewise: true,
      })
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
    if (range) await applyOperator(op, uuid, content, range)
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
      op = (
        { f: 'F', F: 'f', t: 'T', T: 't' } as const
      )[op]
    }
    const target = findChar(content, pos, op, char, count)
    if (target != null) await applyMotionCursor(content, target, visual, anchor)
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
  if (visual && (key === 'd' || key === 'c' || key === 'y' || key === 'x')) {
    const sel = await api.getSelection()
    const op = key === 'x' ? 'd' : key
    const range = sel
      ? { start: sel.start, end: sel.end + 1, linewise: s.mode === 'visual-line' }
      : { start: pos, end: pos + 1, linewise: false }
    await applyOperator(op, uuid, content, range)
    if (op !== 'y') await enterNormal()
    else await enterNormal()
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
    case 'D': {
      await applyOperator('d', uuid, content, {
        start: pos,
        end: lineEnd(content, pos) + 1,
        linewise: false,
      })
      s.resetPending()
      return
    }
    case 'C': {
      await applyOperator('c', uuid, content, {
        start: pos,
        end: lineEnd(content, pos) + 1,
        linewise: false,
      })
      s.resetPending()
      return
    }
    case 's':
      await deleteCharUnderCursor(uuid, content, pos, count)
      await enterInsert()
      return
    default:
      // Unmapped bare key: swallow (it was already vetoed by core) and
      // clear any half-typed count so it can't leak into the next command.
      s.resetPending()
      return
  }
}
