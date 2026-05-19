// Install the modal engine. Two entry points into "normal mode":
//   - while editing, Esc (an editing-mode command, since capture is off in
//     insert so Esc would not arrive via onEditorKeyDown)
//   - any captured key once capture is on (engine handles it)
// Editing starts in insert (capture off, native typing); Esc drops to normal.
import { ILSPluginUser } from '@logseq/libs/dist/LSPlugin'
import * as api from './api'
import { handleKey } from './engine'
import { useVimStore } from './state'
import { enterNormal } from './transitions'

let installed = false

export function installVim(logseq: ILSPluginUser): void {
  if (installed) return
  installed = true

  // Captured keystrokes (normal/visual) -> engine.
  api.onKeyDown((e) => handleKey(e))

  // Insert -> Normal. mode:'editing' so it only fires inside the textarea;
  // this intentionally takes over Esc while editing (expected for Vim).
  logseq.App.registerCommandPalette(
    {
      key: 'vim-modal-escape',
      label: 'Vim: normal mode (Esc)',
      keybinding: { mode: 'editing', binding: 'escape' },
    },
    async () => {
      const s = useVimStore()
      if (s.mode === 'insert') {
        await enterNormal({ clampLeft: true })
      } else {
        // Already modal (e.g. visual): collapse to normal.
        s.resetPending()
        await enterNormal()
      }
    }
  )

  // Manual hook for other entry points / debugging: lets the kept
  // non-editing keybindings (or a user command) drop straight into normal.
  logseq.provideModel({
    async vimEnterNormal() {
      await enterNormal()
    },
  })

  // A block edit always begins in insert; make sure stale capture from a
  // previous block is cleared and the FSM agrees.
  logseq.App.onRouteChanged(async () => {
    const s = useVimStore()
    if (s.mode !== 'insert') {
      s.resetPending()
      s.setMode('insert')
      await api.setCaptureMode(null)
    }
  })
}
