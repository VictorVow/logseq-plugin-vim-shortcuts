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

// Pull settings (master enable / start mode / key remap) into the store.
function applyVimSettings(logseq: ILSPluginUser): void {
  const cfg: any = logseq.settings || {}
  let keymap: Record<string, string> = {}
  const raw = (cfg.vimKeymap ?? '').toString().trim()
  if (raw) {
    try {
      const o = JSON.parse(raw)
      if (o && typeof o === 'object') keymap = o
    } catch (e) {
      console.error('[vim] invalid vimKeymap JSON:', e)
    }
  }
  useVimStore().applySettings({
    enabled: cfg.vimEnabled !== false,
    startInsert: cfg.vimStartInsert !== false,
    keymap,
  })
}

// Reflect the current mode in a toolbar pill. The text is driven by a CSS
// custom property we re-provide on each change — no host-DOM querying.
function setupModeIndicator(logseq: ILSPluginUser): void {
  logseq.provideStyle(`
    .vim-shortcuts-mode-indicator {
      display: inline-flex; align-items: center; height: 100%;
      padding: 0 8px; margin: 0 2px; font: 600 11px/1
        ui-monospace, SFMono-Regular, Menlo, monospace;
      letter-spacing: .08em; border-radius: 4px;
    }
    .vim-shortcuts-mode-indicator::after { content: var(--lsq-vim-mode, ""); }
  `)
  logseq.App.registerUIItem('toolbar', {
    key: 'vim-shortcuts-mode',
    template:
      '<span class="vim-shortcuts-mode-indicator" title="Vim mode"></span>',
  })

  const s = useVimStore()
  let last = ''
  const push = () => {
    const label = s.label
    if (label === last) return
    last = label
    // Insert is muted; modal states use the accent so the pill reads at a
    // glance. Whole indicator style is re-provided under one key.
    const active = s.mode !== 'insert'
    logseq.provideStyle({
      key: 'vim-shortcuts-mode-var',
      style:
        `:root{--lsq-vim-mode:"-- ${label} --"}` +
        `.vim-shortcuts-mode-indicator{` +
        (active
          ? 'color:#fff;background:var(--ls-active-primary-color,#d97706);'
          : 'color:var(--ls-secondary-text-color,#888);background:transparent;') +
        `}`,
    })
  }
  push()
  s.$subscribe(() => push())
}

export function installVim(logseq: ILSPluginUser): void {
  if (installed) return
  installed = true

  applyVimSettings(logseq)
  logseq.onSettingsChanged(() => applyVimSettings(logseq))

  setupModeIndicator(logseq)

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
      if (!s.enabled) {
        // Engine disabled: behave like Logseq's default Esc.
        await logseq.Editor.exitEditingMode(true)
        return
      }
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
