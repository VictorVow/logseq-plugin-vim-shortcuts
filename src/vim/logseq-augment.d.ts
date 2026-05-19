// Ambient typing for the upstreamed plugin editor input-capture API.
//
// These methods/hook live in our forked Logseq host (libs/src/LSPlugin.ts
// IEditorProxy) but are not in the published @logseq/libs 0.0.17 .d.ts.
// At runtime they resolve through the host auto-proxy regardless; this
// augmentation just gives us real types instead of the `Record<string, any>`
// index-signature fallback.
import '@logseq/libs'

declare module '@logseq/libs/dist/LSPlugin' {
  interface IEditorProxy {
    /** Enter (string) or leave (null) a plugin input-capture mode. */
    setInputCaptureMode(mode: string | null): Promise<void>
    /** Move the caret to a character offset in the editing block. */
    setEditingCursorPosition(pos: number): Promise<void>
    /** Current selection in the editing block (normalized start <= end). */
    getEditingSelection(): Promise<{
      start: number
      end: number
      text: string
    } | null>
    /** Set the selection range in the editing block. */
    setEditingSelection(start: number, end: number): Promise<void>
    /**
     * Fires for each bare keystroke while an input-capture mode is active.
     * Core has already vetoed the key synchronously; react here.
     */
    onEditorKeyDown: IUserHook<{
      mode: string
      key: string
      code: string
      shift: boolean
      blockUUID: string
      value: string
      pos: number
    }>
  }
}
