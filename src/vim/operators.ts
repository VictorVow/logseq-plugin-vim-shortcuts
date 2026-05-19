// Operator application: turn an operator + resolved Range into an actual edit
// (delete / change / yank) plus the small standalone edits x / r / ~ / p.
// All buffer math is local; the only host writes are updateBlock + caret.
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
  // Mirror into the shared clipboard cache so the kept block-level
  // pasteNext/pastePrev keybindings interoperate with Vim yanks.
  writeClipboard(text)
}

// op is 'd' | 'c' | 'y'. Returns the caret offset to settle on.
export async function applyOperator(
  op: string,
  uuid: string,
  content: string,
  range: Range
): Promise<void> {
  const [lo, hi] = norm(range)
  const text = content.slice(lo, hi)

  if (op === 'y') {
    yankToRegister(text, range.linewise)
    await api.setCursor(lo)
    return
  }

  // d / c
  const next = content.slice(0, lo) + content.slice(hi)
  yankToRegister(text, range.linewise)
  await api.updateBlock(uuid, next)
  if (op === 'c') {
    await api.setCursor(clamp(next, lo))
    await enterInsert()
  } else {
    await api.setCursor(clamp(next, lo))
  }
}

/** `x` — delete the character under the caret (within the line). */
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
  await api.updateBlock(uuid, next)
  await api.setCursor(pos)
}

/** `~` — toggle case of the character under the caret and advance. */
export async function toggleCase(
  uuid: string,
  content: string,
  pos: number
): Promise<void> {
  if (pos >= content.length || content[pos] === '\n') return
  const c = content[pos]
  const swapped =
    c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()
  const next = content.slice(0, pos) + swapped + content.slice(pos + 1)
  await api.updateBlock(uuid, next)
  await api.setCursor(Math.min(next.length, pos + 1))
}

/** `p` / `P` — paste the register (charwise) after/before the caret. */
export async function paste(
  uuid: string,
  content: string,
  pos: number,
  after: boolean
): Promise<void> {
  const s = useVimStore()
  const text = s.register || readClipboard()
  if (!text) return
  const at = after ? Math.min(content.length, pos + 1) : pos
  const next = content.slice(0, at) + text + content.slice(at)
  await api.updateBlock(uuid, next)
  await api.setCursor(clamp(next, at + text.length - 1))
}
