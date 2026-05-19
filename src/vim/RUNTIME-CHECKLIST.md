# Vim engine — runtime e2e checklist

Everything in `src/vim/` is type- and build-verified (tsc strict + vite, 0
errors) but **not yet runtime-tested**. Runtime verification needs the
**forked Logseq** (the `feat/plugin-editor-input-api` branch, which provides
`setInputCaptureMode` / `onEditorKeyDown` / `get|setEditingSelection` /
`setEditingCursorPosition`) running in Electron with this plugin loaded. It is
interactive (GUI keystrokes) and therefore user-driven.

## Setup

1. Build & run the forked Logseq (logseq repo, branch
   `feat/plugin-editor-input-api`) — use the `logseq-repl` skill /
   `pnpm dev-electron-app`.
2. `pnpm build` here; load `dist/` via **Plugins → Load unpacked plugin**.
3. Confirm the toolbar shows the mode pill (`-- INSERT --` initially).

## Inertness / safety

- [ ] With `vimEnabled` off (settings), editing is completely plain; Esc =
      Logseq default (exit editing). Pill shows `-- INSERT --`.
- [ ] With no block being edited, normal typing/navigation is unchanged
      (capture is only armed while editing + modal).

## Mode transitions

- [ ] Edit a block → starts INSERT (native typing). Esc → `-- NORMAL --`,
      caret nudges one left.
- [ ] `i a I A o O` enter INSERT at the right place; `v` / `V` →
      VISUAL / V-LINE; `R` → REPLACE; Esc steps VISUAL/REPLACE → NORMAL.
- [ ] Block switch / clicking out clears capture (no swallowed keys in the
      next block) — the core `clear-edit!` leak-safety.

## Motions (NORMAL, with counts)

- [ ] `h j k l`, `w b e`, `W B E`, `0 ^ $`, `gg G`, `3w`, `5l`
- [ ] `f{c} F{c} t{c} T{c}`, then `;` and `,`

## Operators × motions/text-objects

- [ ] `dw db de`, `d$ d0 dd`, `cw ciw ci" ca( cit`, `yy yw` then `p`/`P`
- [ ] `2dd`, `d2w`, `guu gUU g~~`, `gUw`, visual `u/U/~`
- [ ] `x` `r{c}` `~` `D` `C` `s`, `R` overwrite + Backspace + Esc

## Registers / dot / undo

- [ ] `"ayy` then `"ap`; unnamed `yy`/`p` still interop with block paste
- [ ] `.` repeats last change (`x`, `dw`, `r{c}`, `p`); not motions/yank
- [ ] `u` triggers Logseq undo

## Kept subsystems (regression)

- [ ] `/` search: query, `n`/`N` reveal+select match (no `<mark>` DOM), Esc
- [ ] Marks toolbar/commands; `:` command palette; external-search keys use
      the live selection; block ops (indent/collapse/sibling nav, counts)

## Known first-pass limits (expected)

- `.` after `c/ciw` replays the delete + enters insert but does not re-type
  inserted text.
- Cross-block `j/k` while modal is the kept block-API path (engine `j/k` move
  by visual line *within* a multi-line block only).
- `vimStartInsert=false` is advisory (no host edit-start signal).
- Riskiest: `onEditorKeyDown` latency under held-key repeat (Postmate). The
  sync veto guarantees no key leaks; watch reaction lag and coalesce if poor.

## Push gate

Before any `git push`/PR on the **logseq** repo (Part A), per its
`CLAUDE.md`: offer to locally test `.github/workflows` first. Nothing has
been pushed.
