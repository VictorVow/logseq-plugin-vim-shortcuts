// Modal state for the Vim engine. A Pinia store (consistent with the rest of
// the plugin) so the toolbar mode indicator can react to it, but the hot
// keystroke path only touches plain fields/actions (no async, no awaits).
import { defineStore } from 'pinia'

export type VimMode =
  | 'insert'
  | 'normal'
  | 'visual'
  | 'visual-line'
  | 'replace'

export type FindOp = 'f' | 'F' | 't' | 'T'

export interface LastFind {
  op: FindOp
  char: string
}

export interface RegisterValue {
  text: string
  linewise: boolean
}

interface VimState {
  mode: VimMode
  // Operator awaiting a motion/text-object (the `d` in `d2w`). null = none.
  // Also holds the case operators 'gu' | 'gU' | 'g~'.
  pendingOperator: string | null
  count: string
  // Unnamed register + named registers (a-z, 0). pendingRegister is the
  // `"x` selection in effect for the next yank/delete/paste.
  register: string
  registerLinewise: boolean
  registers: Record<string, RegisterValue>
  pendingRegister: string | null
  awaitingRegister: boolean
  visualAnchor: number
  lastFind: LastFind | null
  awaitingChar: 'r' | FindOp | null
  pendingTextObject: 'i' | 'a' | null
  gPending: boolean
  // dot-repeat: keys of the in-flight command, and of the last *change*.
  recording: string[]
  changeDirty: boolean
  lastChange: string[] | null
  replaying: boolean
  // settings-driven
  enabled: boolean
  startInsert: boolean
  keymap: Record<string, string>
}

export const useVimStore = defineStore('vim', {
  state: (): VimState => ({
    mode: 'insert',
    pendingOperator: null,
    count: '',
    register: '',
    registerLinewise: false,
    registers: {},
    pendingRegister: null,
    awaitingRegister: false,
    visualAnchor: 0,
    lastFind: null,
    awaitingChar: null,
    pendingTextObject: null,
    gPending: false,
    recording: [],
    changeDirty: false,
    lastChange: null,
    replaying: false,
    enabled: true,
    startInsert: true,
    keymap: {},
  }),
  getters: {
    isNormal: (s) => s.mode === 'normal',
    isVisual: (s) => s.mode === 'visual' || s.mode === 'visual-line',
    effectiveCount: (s) => {
      const n = parseInt(s.count, 10)
      return Number.isFinite(n) && n > 0 ? n : 1
    },
    hasExplicitCount: (s) => s.count.length > 0,
    label: (s) =>
      s.mode === 'normal'
        ? 'NORMAL'
        : s.mode === 'visual'
          ? 'VISUAL'
          : s.mode === 'visual-line'
            ? 'V-LINE'
            : s.mode === 'replace'
              ? 'REPLACE'
              : 'INSERT',
  },
  actions: {
    setMode(mode: VimMode) {
      this.mode = mode
    },
    resetPending() {
      // If the just-finished command mutated the buffer, snapshot its keys
      // for `.` before clearing the recording.
      if (this.changeDirty && !this.replaying && this.recording.length) {
        this.lastChange = this.recording.slice()
      }
      this.pendingOperator = null
      this.count = ''
      this.awaitingChar = null
      this.pendingTextObject = null
      this.gPending = false
      this.pendingRegister = null
      this.awaitingRegister = false
      this.recording = []
      this.changeDirty = false
    },
    recordKey(key: string) {
      if (!this.replaying) this.recording.push(key)
    },
    markDirty() {
      this.changeDirty = true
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
    setAwaitingRegister(v: boolean) {
      this.awaitingRegister = v
    },
    setPendingRegister(name: string | null) {
      this.pendingRegister = name
    },
    // Yank/delete into the unnamed register, plus the named one when `"x`
    // selected it (uppercase appends, like Vim).
    setRegister(text: string, linewise = false) {
      this.register = text
      this.registerLinewise = linewise
      const r = this.pendingRegister
      if (r && /[a-zA-Z0-9]/.test(r)) {
        const key = r.toLowerCase()
        if (r >= 'A' && r <= 'Z' && this.registers[key]) {
          this.registers[key] = {
            text: this.registers[key].text + text,
            linewise,
          }
        } else {
          this.registers[key] = { text, linewise }
        }
      }
    },
    readRegister(): RegisterValue {
      const r = this.pendingRegister
      if (r && this.registers[r.toLowerCase()]) {
        return this.registers[r.toLowerCase()]
      }
      return { text: this.register, linewise: this.registerLinewise }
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
    setReplaying(v: boolean) {
      this.replaying = v
    },
    // Throw away the in-flight recording without snapshotting it (used by
    // `.` so the dot command itself never becomes the new last change).
    discardRecording() {
      this.recording = []
      this.changeDirty = false
    },
    applySettings(p: {
      enabled?: boolean
      startInsert?: boolean
      keymap?: Record<string, string>
    }) {
      if (typeof p.enabled === 'boolean') this.enabled = p.enabled
      if (typeof p.startInsert === 'boolean') this.startInsert = p.startInsert
      if (p.keymap) this.keymap = p.keymap
    },
  },
})
