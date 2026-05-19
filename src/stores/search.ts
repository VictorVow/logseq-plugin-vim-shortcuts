// Page search store.
//
// The legacy fake-cursor / DOM-<mark>-injection / position-map machinery is
// gone (C4) and the inert compatibility stubs have been removed (C5b) now
// that every consumer is migrated. In-textarea Vim editing is owned by
// src/vim. This store is purely the genuine "/" page search, with matches
// revealed via the upstreamed selection API (editBlock +
// setEditingSelection) instead of injecting <mark> nodes into the host DOM.
import { hideMainUI } from "@/common/funcs";
import { BlockEntity, BlockUUID } from "@logseq/libs/dist/LSPlugin";
import { defineStore } from "pinia";

const expandParents = async (uuid: BlockUUID) => {
  const block = await logseq.Editor.getBlock(uuid);
  if (block && block.parent && block.parent.id !== block.page.id) {
    const parentBlock = await logseq.Editor.getBlock(block.parent.id);
    if (parentBlock && parentBlock["collapsed?"]) {
      await logseq.Editor.setBlockCollapsed(parentBlock.uuid, { flag: false });
    }
    if (parentBlock) await expandParents(parentBlock.uuid);
  }
};

const flatBlocks = (blocks: BlockEntity[]) => {
  let flat: { uuid: string; content: string }[] = [];
  blocks.forEach((block) => {
    if (block.content) {
      flat.push({ uuid: block.uuid, content: block.content });
    }
    if (block.children) {
      flat = flat.concat(flatBlocks(block.children as BlockEntity[]));
    }
  });
  return flat;
};

const hasUpperCase = (keyword: string) =>
  keyword.toLowerCase() !== keyword;

// Smart-case substring matches across all (flattened) blocks.
const findAllMatches = (keyword: string, blocks: any[]) => {
  const matches: any[] = [];
  blocks.forEach((block, blockIndex) => {
    const content: string = block.content;
    const cased = hasUpperCase(keyword);
    const haystack = cased ? content : content.toLowerCase();
    const needle = cased ? keyword : keyword.toLowerCase();
    let from = 0;
    let at = haystack.indexOf(needle, from);
    while (at >= 0) {
      matches.push({
        blockIndex,
        matchOffset: at,
        uuid: block.uuid,
        content: block.content,
      });
      from = at + 1;
      at = haystack.indexOf(needle, from);
    }
  });
  return matches;
};

// Reveal a match by expanding ancestors, scrolling, and selecting the hit
// text with the real editor selection API (no DOM injection).
const revealMatch = async (
  pageName: string,
  match: any,
  keyword: string
) => {
  await expandParents(match.uuid);
  logseq.Editor.scrollToBlockInPage(pageName, match.uuid);
  if (!keyword) return;
  try {
    await logseq.Editor.editBlock(match.uuid, { pos: match.matchOffset });
    await logseq.Editor.setEditingSelection(
      match.matchOffset,
      match.matchOffset + keyword.length
    );
  } catch (e) {
    console.error(e);
  }
};

export const useSearchStore = defineStore("search", {
  state: () => ({
    visible: false,
    input: "",
    cursor: -1,
    flatedBlocks: [] as any[],
    allMatches: [] as any[],
    currentPageName: "",
    timer: null as any,
    isSearching: false,
  }),
  actions: {
    toggle() {
      this.visible = !this.visible;
    },
    show() {
      this.visible = true;
    },
    hide() {
      this.visible = false;
    },
    emptyInput() {
      this.input = "";
    },

    async search(hideUI = false) {
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(async () => {
        if (this.isSearching) return;
        if (!this.input || this.input.trim() === "") {
          this.cursor = -1;
          this.allMatches = [];
          this.flatedBlocks = [];
          return;
        }
        this.isSearching = true;
        try {
          this.cursor = -1;
          let flated: any[] = [];
          let page: any = await logseq.Editor.getCurrentPage();
          if (page) {
            const blocks = await logseq.Editor.getCurrentPageBlocksTree();
            flated = flatBlocks(blocks);
          } else {
            const block = await logseq.Editor.getCurrentBlock();
            if (block) {
              page = await logseq.Editor.getPage(block.page.id);
              const blocks = await logseq.Editor.getPageBlocksTree(page.name);
              flated = flatBlocks(blocks);
            }
          }
          this.flatedBlocks = flated;
          this.currentPageName = page ? page.name : "";
          if (!this.currentPageName) {
            logseq.UI.showMsg("No page selected");
            return;
          }
          this.allMatches = findAllMatches(this.input, this.flatedBlocks);
          if (this.allMatches.length > 0) {
            this.cursor = 0;
            if (hideUI) hideMainUI();
            await revealMatch(
              this.currentPageName,
              this.allMatches[0],
              this.input
            );
          } else {
            logseq.UI.showMsg("Pattern not found: " + this.input);
          }
        } finally {
          this.isSearching = false;
        }
      }, 300);
    },

    async searchNext() {
      if (!this.input) {
        logseq.UI.showMsg("No search pattern provide, press / to input!");
        return;
      }
      if (
        this.allMatches.length > 0 &&
        this.cursor >= 0 &&
        this.cursor < this.allMatches.length
      ) {
        const cur = this.allMatches[this.cursor];
        const block = await logseq.Editor.getBlock(cur.uuid);
        if (block && block.content !== cur.content) {
          await this.search(false);
          return;
        }
      }
      this.cursor++;
      if (this.cursor >= this.allMatches.length) {
        logseq.UI.showMsg("search hit BOTTOM, continuing at TOP");
        this.cursor = 0;
      }
      if (this.allMatches.length > 0) {
        await revealMatch(
          this.currentPageName,
          this.allMatches[this.cursor],
          this.input
        );
      } else {
        logseq.UI.showMsg("No matches found");
      }
    },

    async searchPrev() {
      if (!this.input) {
        logseq.UI.showMsg("No search pattern provide, press / to input!");
        return;
      }
      if (
        this.allMatches.length > 0 &&
        this.cursor >= 0 &&
        this.cursor < this.allMatches.length
      ) {
        const cur = this.allMatches[this.cursor];
        const block = await logseq.Editor.getBlock(cur.uuid);
        if (block && block.content !== cur.content) {
          await this.search(false);
          return;
        }
      }
      this.cursor--;
      if (this.cursor < 0) {
        logseq.UI.showMsg("search hit TOP, continuing at BOTTOM");
        this.cursor = this.allMatches.length - 1;
      }
      if (this.allMatches.length > 0) {
        await revealMatch(
          this.currentPageName,
          this.allMatches[this.cursor],
          this.input
        );
      } else {
        logseq.UI.showMsg("No matches found");
      }
    },

    // Still meaningful: the current "/" match (used by jump-then-edit
    // keybindings). Returns null when there is no active match.
    getCurrentMatch() {
      if (this.cursor >= 0 && this.cursor < this.allMatches.length) {
        return this.allMatches[this.cursor];
      }
      return null;
    },
  },
});
