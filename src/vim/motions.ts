// Pure motion + text-object resolution. Everything here is plain string math
// over (content, caret) — no Logseq calls, no DOM. This is exactly the layer
// the old plugin could not have (it never had the real buffer + caret); now
// it does, so Vim motions are computed honestly instead of simulated.

export type Range = { start: number; end: number; linewise: boolean }

const isBlank = (c: string) => c === ' ' || c === '\t' || c === '\n'

// 0 = blank, 2 = word ([A-Za-z0-9_] + non-ASCII), 1 = punctuation.
function charClass(c: string): 0 | 1 | 2 {
  if (isBlank(c)) return 0
  if (/[A-Za-z0-9_]/.test(c) || c.charCodeAt(0) > 127) return 2
  return 1
}

export function clamp(content: string, pos: number): number {
  if (pos < 0) return 0
  if (pos > content.length) return content.length
  return pos
}

// --- line geometry (block content can be multi-line) ---

export function lineStart(content: string, pos: number): number {
  const nl = content.lastIndexOf('\n', Math.max(0, pos - 1))
  return nl < 0 ? 0 : nl + 1
}

export function lineEndExclusive(content: string, pos: number): number {
  const nl = content.indexOf('\n', pos)
  return nl < 0 ? content.length : nl
}

// `$` target: last character of the line (or the line start when empty).
export function lineEnd(content: string, pos: number): number {
  const s = lineStart(content, pos)
  const e = lineEndExclusive(content, pos)
  return e > s ? e - 1 : s
}

export function firstNonBlank(content: string, pos: number): number {
  const s = lineStart(content, pos)
  const e = lineEndExclusive(content, pos)
  let p = s
  while (p < e && (content[p] === ' ' || content[p] === '\t')) p++
  return p < e ? p : s
}

// --- character / word motions ---

export function charLeft(content: string, pos: number, count = 1): number {
  const s = lineStart(content, pos)
  return Math.max(s, pos - count)
}

export function charRight(content: string, pos: number, count = 1): number {
  const e = lineEnd(content, pos)
  return Math.min(e, pos + count)
}

function wordForwardOnce(content: string, pos: number): number {
  const n = content.length
  if (pos >= n) return n
  const c0 = charClass(content[pos])
  if (c0 !== 0) {
    while (pos < n && charClass(content[pos]) === c0) pos++
  }
  while (pos < n && charClass(content[pos]) === 0) pos++
  return pos
}

export function wordForward(content: string, pos: number, count = 1): number {
  for (let i = 0; i < count; i++) pos = wordForwardOnce(content, pos)
  return Math.min(pos, content.length)
}

function wordBackwardOnce(content: string, pos: number): number {
  if (pos <= 0) return 0
  pos--
  while (pos > 0 && charClass(content[pos]) === 0) pos--
  const c = charClass(content[pos])
  while (pos > 0 && charClass(content[pos - 1]) === c) pos--
  return pos
}

export function wordBackward(content: string, pos: number, count = 1): number {
  for (let i = 0; i < count; i++) pos = wordBackwardOnce(content, pos)
  return Math.max(0, pos)
}

function wordEndOnce(content: string, pos: number): number {
  const n = content.length
  if (pos >= n - 1) return Math.max(0, n - 1)
  pos++
  while (pos < n && charClass(content[pos]) === 0) pos++
  if (pos >= n) return n - 1
  const c = charClass(content[pos])
  while (pos + 1 < n && charClass(content[pos + 1]) === c) pos++
  return pos
}

export function wordEnd(content: string, pos: number, count = 1): number {
  for (let i = 0; i < count; i++) pos = wordEndOnce(content, pos)
  return Math.min(pos, Math.max(0, content.length - 1))
}

// --- WORD motions (W/B/E): blank-delimited, punctuation is not a break ---

const classW = (c: string): 0 | 1 => (isBlank(c) ? 0 : 1)

export function wordForwardW(content: string, pos: number, count = 1): number {
  const n = content.length
  for (let i = 0; i < count; i++) {
    if (pos >= n) break
    if (classW(content[pos]) !== 0) {
      while (pos < n && classW(content[pos]) !== 0) pos++
    }
    while (pos < n && classW(content[pos]) === 0) pos++
  }
  return Math.min(pos, n)
}

export function wordBackwardW(content: string, pos: number, count = 1): number {
  for (let i = 0; i < count; i++) {
    if (pos <= 0) break
    pos--
    while (pos > 0 && classW(content[pos]) === 0) pos--
    while (pos > 0 && classW(content[pos - 1]) !== 0) pos--
  }
  return Math.max(0, pos)
}

export function wordEndW(content: string, pos: number, count = 1): number {
  const n = content.length
  for (let i = 0; i < count; i++) {
    if (pos >= n - 1) return Math.max(0, n - 1)
    pos++
    while (pos < n && classW(content[pos]) === 0) pos++
    if (pos >= n) return n - 1
    while (pos + 1 < n && classW(content[pos + 1]) !== 0) pos++
  }
  return Math.min(pos, Math.max(0, n - 1))
}

// --- find char (confined to the current line, like Vim) ---

export function findChar(
  content: string,
  pos: number,
  op: 'f' | 'F' | 't' | 'T',
  ch: string,
  count = 1
): number | null {
  const forward = op === 'f' || op === 't'
  const till = op === 't' || op === 'T'
  const s = lineStart(content, pos)
  const e = lineEndExclusive(content, pos)
  let p = pos
  for (let i = 0; i < count; i++) {
    if (forward) {
      let q = p + 1 + (till ? 1 : 0)
      while (q < e && content[q] !== ch) q++
      if (q >= e || content[q] !== ch) return null
      p = till ? q - 1 : q
    } else {
      let q = p - 1 - (till ? 1 : 0)
      while (q >= s && content[q] !== ch) q--
      if (q < s || content[q] !== ch) return null
      p = till ? q + 1 : q
    }
  }
  return p
}

// --- text objects: word and bracket/quote pairs ---

const PAIRS: Record<string, [string, string]> = {
  '(': ['(', ')'], ')': ['(', ')'], b: ['(', ')'],
  '{': ['{', '}'], '}': ['{', '}'], B: ['{', '}'],
  '[': ['[', ']'], ']': ['[', ']'],
  '<': ['<', '>'], '>': ['<', '>'],
}
const QUOTES = new Set(['"', "'", '`'])

function wordObject(
  content: string,
  pos: number,
  around: boolean
): Range | null {
  const n = content.length
  if (n === 0) return null
  const p = Math.min(pos, n - 1)
  const cls = charClass(content[p])
  let start = p
  let end = p
  while (start > 0 && charClass(content[start - 1]) === cls) start--
  while (end + 1 < n && charClass(content[end + 1]) === cls) end++
  let last = end + 1
  if (around) {
    while (last < n && charClass(content[last]) === 0) last++
    if (last === end + 1) {
      while (start > 0 && charClass(content[start - 1]) === 0) start--
    }
  }
  return { start, end: last, linewise: false }
}

function pairObject(
  content: string,
  pos: number,
  open: string,
  close: string,
  around: boolean
): Range | null {
  let depth = 0
  let openIdx = -1
  for (let i = pos; i >= 0; i--) {
    const c = content[i]
    if (c === close && i !== pos) depth++
    else if (c === open) {
      if (depth === 0) {
        openIdx = i
        break
      }
      depth--
    }
  }
  if (openIdx < 0) return null
  depth = 0
  let closeIdx = -1
  for (let i = openIdx + 1; i < content.length; i++) {
    const c = content[i]
    if (c === open) depth++
    else if (c === close) {
      if (depth === 0) {
        closeIdx = i
        break
      }
      depth--
    }
  }
  if (closeIdx < 0) return null
  return around
    ? { start: openIdx, end: closeIdx + 1, linewise: false }
    : { start: openIdx + 1, end: closeIdx, linewise: false }
}

function quoteObject(
  content: string,
  pos: number,
  q: string,
  around: boolean
): Range | null {
  const s = lineStart(content, pos)
  const e = lineEndExclusive(content, pos)
  const idx: number[] = []
  for (let i = s; i < e; i++) if (content[i] === q) idx.push(i)
  for (let k = 0; k + 1 < idx.length; k += 2) {
    const a = idx[k]
    const b = idx[k + 1]
    if (pos >= a && pos <= b) {
      return around
        ? { start: a, end: b + 1, linewise: false }
        : { start: a + 1, end: b, linewise: false }
    }
  }
  return null
}

// kind is the two chars after the operator, e.g. "iw", "a(", 'i"'.
export function resolveTextObject(
  content: string,
  pos: number,
  kind: string
): Range | null {
  const around = kind[0] === 'a'
  const what = kind[1]
  if (what === 'w' || what === 'W') return wordObject(content, pos, around)
  if (QUOTES.has(what)) return quoteObject(content, pos, what, around)
  const pair = PAIRS[what]
  if (pair) return pairObject(content, pos, pair[0], pair[1], around)
  return null
}

// Resolve a charwise/linewise motion key into an operator Range from `pos`.
// `motion` is the key already stripped of count; count is applied here.
export function resolveMotionRange(
  content: string,
  pos: number,
  motion: string,
  count: number
): Range | null {
  switch (motion) {
    case 'w': {
      // Operator-pending `w` is exclusive and (for `dw`) does not cross
      // the line end onto the next word's whitespace.
      const t = wordForward(content, pos, count)
      return { start: pos, end: t, linewise: false }
    }
    case 'b':
      return { start: wordBackward(content, pos, count), end: pos, linewise: false }
    case 'e': {
      const t = wordEnd(content, pos, count)
      return { start: pos, end: t + 1, linewise: false }
    }
    case 'W':
      return { start: pos, end: wordForwardW(content, pos, count), linewise: false }
    case 'B':
      return { start: wordBackwardW(content, pos, count), end: pos, linewise: false }
    case 'E':
      return { start: pos, end: wordEndW(content, pos, count) + 1, linewise: false }
    case '$':
      return { start: pos, end: lineEnd(content, pos) + 1, linewise: false }
    case '0':
      return { start: lineStart(content, pos), end: pos, linewise: false }
    case '^':
      return { start: firstNonBlank(content, pos), end: pos, linewise: false }
    case 'h':
      return { start: charLeft(content, pos, count), end: pos, linewise: false }
    case 'l':
      return { start: pos, end: charRight(content, pos, count), linewise: false }
    default:
      return null
  }
}
