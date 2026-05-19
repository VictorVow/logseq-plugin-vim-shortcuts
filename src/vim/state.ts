// Modal state for the Vim engine. A Pinia store (consistent with the rest of
// the plugin) so the toolbar mode indicator can react to it later, but the
// hot keystroke path only touches plain fields/actions (no async, no awaits).
import { defineStore } from 'pinia'

export type VimMode = 'insert' | 'normal' | 'visual' | 'visual-line'

export type FindOp = 'f' | 'F' | 't' | 'T'

export interface LastFind {
  op: FindOp
  char: string
}

interface VimState {
  mode: VimMode
  // Operator awaiting a motion/text-object (the `d` in `d2w`). null = none.
  pendingOperator: string | null
  // Digits accumulated for a count prefix ("" = no explicit count).
  count: string
  // Unnamed register: last yank/delete text + whether it was line-wise.
  register: string
  registerLinewise: boolean
  // Anchor offset for visual / visual-line selection.
  visualAnchor: number
  // Last f/F/t/T for `;` and `,`.
  lastFind: LastFind | null
  // Pending single-char operand (the `r` in `r<char>`, or f/F/t/T target).
  awaitingChar: 'r' | FindOp | null
  // Half-typed text-object after an operator: 'i' or 'a' awaiting its target
  // (the `i` in `di w`). null = not in a text-object.
  pendingTextObject: 'i' | 'a' | null
  // `g` prefix latch for two-key `gg`.
  gPending: boolean
}

export const useVimStore = defineStore('vim', {
  state: (): VimState => ({
    mode: 'insert',
    pendingOperator: null,
    count: '',
    register: '',
    registerLinewise: false,
    visualAnchor: 0,
    lastFind: null,
    awaitingChar: null,
    pendingTextObject: null,
    gPending: false,
  }),
  getters: {
    isNormal: (s) => s.mode === 'normal',
    isVisual: (s) => s.mode === 'visual' || s.mode === 'visual-line',
    // Effective numeric count (defaults to 1 when none typed).
    effectiveCount: (s) => {
      const n = parseInt(s.count, 10)
      return Number.isFinite(n) && n > 0 ? n : 1
    },
    hasExplicitCount: (s) => s.count.length > 0,
    // Short label for the mode indicator.
    label: (s) =>
      s.mode === 'normal'
        ? 'NORMAL'
        : s.mode === 'visual'
          ? 'VISUAL'
          : s.mode === 'visual-line'
            ? 'V-LINE'
            : 'INSERT',
  },
  actions: {
    setMode(mode: VimMode) {
      this.mode = mode
    },
    // Clear the per-command transients (count/operator/awaitingChar) but keep
    // mode, register and lastFind. Called after every completed command.
    resetPending() {
      this.pendingOperator = null
      this.count = ''
      this.awaitingChar = null
      this.pendingTextObject = null
      this.gPending = false
    },
    setPendingTextObject(kind: 'i' | 'a' | null) {
      this.pendingTextObject = kind
    },
    setGPending(v: boolean) {
      this.gPending = v
    },
    pushCount(digit: string) {
      this.count += digit
    },
    setOperator(op: string) {
      this.pendingOperator = op
    },
    setRegister(text: string, linewise = false) {
      this.register = text
      this.registerLinewise = linewise
    },
    setLastFind(op: FindOp, char: string) {
      this.lastFind = { op, char }
    },
    setAwaitingChar(kind: 'r' | FindOp | null) {
      this.awaitingChar = kind
    },
    setVisualAnchor(pos: number) {
      this.visualAnchor = pos
    },
  },
})
