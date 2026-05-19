// Mode transitions = (Pinia mode field) + (core input-capture flag). Insert
// mode releases capture so keystrokes type normally; normal/visual hold it so
// every key arrives via onEditorKeyDown instead.
import * as api from './api'
import { useVimStore } from './state'

export async function enterInsert(): Promise<void> {
  const s = useVimStore()
  s.resetPending()
  s.setMode('insert')
  await api.setCaptureMode(null)
}

export async function enterNormal(
  opts: { clampLeft?: boolean } = {}
): Promise<void> {
  const s = useVimStore()
  if (!s.enabled) return enterInsert()
  const wasInsert = s.mode === 'insert'
  s.resetPending()
  s.setMode('normal')
  await api.setCaptureMode('vim')
  // Vim nudges the caret one left when leaving insert (unless at col 0).
  if (opts.clampLeft && wasInsert) {
    const pos = await api.getCursor()
    if (pos > 0) await api.setCursor(pos - 1)
  }
}

export async function enterVisual(line: boolean): Promise<void> {
  const s = useVimStore()
  if (!s.enabled) return enterInsert()
  const pos = await api.getCursor()
  s.resetPending()
  s.setVisualAnchor(pos)
  s.setMode(line ? 'visual-line' : 'visual')
  await api.setCaptureMode('vim')
  if (line) {
    const sel = await api.getSelection()
    if (sel) await api.setSelection(sel.start, sel.end)
  } else {
    await api.setSelection(pos, pos)
  }
}
