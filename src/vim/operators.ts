// Operator application: turn an operator + resolved Range into an actual edit
// (delete / change / yank / case) plus the small standalone edits
// x / r / ~ / p and the R replace-mode typing. All buffer math is local; the
// only host writes are updateBlock + caret. Mutations mark the store dirty so
// `.` can repeat the last change.
import { readClipboard, writeClipboard } from '@/common/funcs'
import * as api from './api'
import { useVimStore } from './state'
import type { Range } from './motions'
import { clamp } from './motions'
import { enterInsert } from './transitions'

function norm(r: Range): [number, number] {
  return [Math.min(r.start, r.end), Math.max(r.start, r.end)]
}

function yankToRegister(text: string, linewise: boolean): void {
  const s = useVimStore()
  s.setRegister(text, linewise)
  // Mirror the unnamed register into the shared clipboard cache so the kept
  // block-level pasteNext/pastePrev keybindings interoperate with Vim yanks.
  if (!s.pendingRegister) writeClipboard(text)
}

function swapCase(str: string): string {
  let out = ''
  for (const c of str) {
    out += c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()
  }
  return out
}

// op is 'd' | 'c' | 'y'.
export async function applyOperator(
  op: string,
  uuid: string,
  content: string,
  range: Range
): Promise<void> {
  const s = useVimStore()
  const [lo, hi] = norm(range)
  const text = content.slice(lo, hi)

  if (op === 'y') {
    yankToRegister(text, range.linewise)
    await api.setCursor(lo)
    return
  }

  const next = content.slice(0, lo) + content.slice(hi)
  yankToRegister(text, range.linewise)
  s.markDirty()
  await api.updateBlock(uuid, next)
  await api.setCursor(clamp(next, lo))
  if (op === 'c') await enterInsert()
}

// Case operators: 'gu' (lower), 'gU' (upper), 'g~' (toggle).
export async function applyCaseOperator(
  kind: string,
  uuid: string,
  content: string,
  range: Range
): Promise<void> {
  const s = useVimStore()
  const [lo, hi] = norm(range)
  const seg = content.slice(lo, hi)
  const out =
    kind === 'gu'
      ? seg.toLowerCase()
      : kind === 'gU'
        ? seg.toUpperCase()
        : swapCase(seg)
  const next = content.slice(0, lo) + out + content.slice(hi)
  s.markDirty()
  await api.updateBlock(uuid, next)
  await api.setCursor(clamp(next, lo))
}

/** `x` — delete the character(s) under the caret (within the line). */
export async function deleteCharUnderCursor(
  uuid: string,
  content: string,
  pos: number,
  count = 1
): Promise<void> {
  if (pos >= content.length || content[pos] === '\n') return
  const hi = Math.min(content.length, pos + count)
  let end = pos
  while (end < hi && content[end] !== '\n') end++
  const text = content.slice(pos, end)
  const next = content.slice(0, pos) + content.slice(end)
  yankToRegister(text, false)
  useVimStore().markDirty()
  await api.updateBlock(uuid, next)
  await api.setCursor(clamp(next, pos))
}

/** `r<char>` — replace the character under the caret, caret stays put. */
export async function replaceChar(
  uuid: string,
  content: string,
  pos: number,
  ch: string
): Promise<void> {
  if (pos >= content.length || content[pos] === '\n') return
  const next = content.slice(0, pos) + ch + content.slice(pos + 1)
  useVimStore().markDirty()
  await api.updateBlock(uuid, next)
  await api.setCursor(pos)
}

/** R replace-mode: overwrite the char under the caret and advance. */
export async function replaceTypeChar(
  uuid: string,
  content: string,
  pos: number,
  ch: string
): Promise<void> {
  const atEnd = pos >= content.length || content[pos] === '\n'
  const next = atEnd
    ? content.slice(0, pos) + ch + content.slice(pos)
    : content.slice(0, pos) + ch + content.slice(pos + 1)
  useVimStore().markDirty()
  await api.updateBlock(uuid, next)
  await api.setCursor(Math.min(next.length, pos + 1))
}

/** `~` — toggle case of the character under the caret and advance. */
export async function toggleCase(
  uuid: string,
  content: string,
  pos: number
): Promise<void> {
  if (pos >= content.length || content[pos] === '\n') return
  const next =
    content.slice(0, pos) + swapCase(content[pos]) + content.slice(pos + 1)
  useVimStore().markDirty()
  await api.updateBlock(uuid, next)
  await api.setCursor(Math.min(next.length, pos + 1))
}

/** `p` / `P` — paste the active register (charwise) after/before caret. */
export async function paste(
  uuid: string,
  content: string,
  pos: number,
  after: boolean
): Promise<void> {
  const s = useVimStore()
  const reg = s.readRegister()
  const text = reg.text || readClipboard()
  if (!text) return
  const at = after ? Math.min(content.length, pos + 1) : pos
  const next = content.slice(0, at) + text + content.slice(at)
  s.markDirty()
  await api.updateBlock(uuid, next)
  await api.setCursor(clamp(next, at + text.length - 1))
}
