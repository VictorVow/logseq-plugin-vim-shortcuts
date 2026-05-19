// Typed adapter over the Logseq editor input-capture API plus the existing
// block APIs the modal engine needs. Keeping every host call behind this
// module means the rest of the engine never touches `logseq.*` directly and
// stays easy to test/reason about.
import '@logseq/libs'

export type CaptureMode = 'vim' | null

export interface EditorKeyEvent {
  mode: string
  key: string
  code: string
  shift: boolean
  blockUUID: string
  // Block text + caret offset at the instant the key was pressed. Using
  // these (instead of re-reading over Postmate) keeps motions allocation-
  // and round-trip-free, which is what makes rapid `j`/`l` feel native.
  value: string
  pos: number
}

/** Enter/leave the core input-capture gate. */
export async function setCaptureMode(mode: CaptureMode): Promise<void> {
  await logseq.Editor.setInputCaptureMode(mode)
}

/** Subscribe to captured keystrokes. Returns an unsubscribe fn. */
export function onKeyDown(cb: (e: EditorKeyEvent) => void): () => void {
  return logseq.Editor.onEditorKeyDown(cb as any)
}

export async function getCursor(): Promise<number> {
  const p: any = await logseq.Editor.getEditingCursorPosition()
  return p?.pos ?? 0
}

export async function setCursor(pos: number): Promise<void> {
  await logseq.Editor.setEditingCursorPosition(pos)
}

export async function getSelection(): Promise<{
  start: number
  end: number
  text: string
} | null> {
  return await logseq.Editor.getEditingSelection()
}

export async function setSelection(
  start: number,
  end: number
): Promise<void> {
  await logseq.Editor.setEditingSelection(start, end)
}

export async function getEditingContent(): Promise<string> {
  return (await logseq.Editor.getEditingBlockContent()) ?? ''
}

export async function getEditingBlockUUID(): Promise<string | null> {
  const b: any = await logseq.Editor.getCurrentBlock()
  return b?.uuid ?? null
}

export async function updateBlock(
  uuid: string,
  content: string
): Promise<void> {
  await logseq.Editor.updateBlock(uuid, content)
}

/** True while a block textarea is focused/editing. */
export async function isEditing(): Promise<boolean> {
  const r: any = await logseq.Editor.checkEditing()
  return !!r
}

/** `o` / `O` — open a sibling block after/before the current one. */
export async function openNewBlock(after: boolean): Promise<void> {
  const cur: any = await logseq.Editor.getCurrentBlock()
  if (!cur?.uuid) return
  const nb: any = await logseq.Editor.insertBlock(cur.uuid, '', {
    sibling: true,
    before: !after,
  })
  if (nb?.uuid) await logseq.Editor.editBlock(nb.uuid)
}

/** Run a built-in Logseq editor command (undo/redo/indent/...). */
export async function invokeEditorCommand(id: string): Promise<void> {
  await logseq.App.invokeExternalCommand(id as any)
}
