import "@logseq/libs";
import "./style.css";
import "element-plus/dist/index.css";

import { createApp } from "vue";
import App from "./App.vue";

import {
  initSettings,
  loadMarks,
  setHotkeys,
  getCommandFromHistoryBack,
  getCommandFromHistoryForward,
  hideMainUI,
} from "./common/funcs";
import bottom from "./keybindings/bottom";
// changeCase / changeCaseUpperCase / changeCaseLowerCase -> engine gu/gU/g~
import changeCurrentBlock from "./keybindings/changeCurrentBlock";
import collapse from "./keybindings/collapse";
import command from "./keybindings/command";
import copyCurrentBlockContent from "./keybindings/copyCurrentBlockContent";
import copyCurrentBlockRef from "./keybindings/copyCurrentBlockRef";
import deleteCurrentBlock from "./keybindings/deleteCurrentBlock";
import down from "./keybindings/down";
import exitEditing from "./keybindings/exitEditing";
import extend from "./keybindings/extend";
import highlightFocusIn from "./keybindings/highlightFocusIn";
import highlightFocusOut from "./keybindings/highlightFocusOut";
import indent from "./keybindings/indent";
import insert from "./keybindings/insert";
import insertBefore from "./keybindings/insertBefore";
import joinNextLine from "./keybindings/joinNextLine";
// Motions / char-search are owned by the modal engine (src/vim) now —
// left/right/word*/lineEnd/findChar*/repeatCharSearch* removed.
import jumpInto from "./keybindings/jumpInto";
import mark from "./keybindings/mark";
import nextNewBlock from "./keybindings/nextNewBlock";
import nextSibling from "./keybindings/nextSibling";
import number from "./keybindings/number";
import outdent from "./keybindings/outdent";
import pasteNext from "./keybindings/pasteNext";
import pastePrev from "./keybindings/pastePrev";
import prevNewBlock from "./keybindings/prevNewBlock";
import prevSibling from "./keybindings/prevSibling";
import redo from "./keybindings/redo";
// replace -> engine `r`
import search from "./keybindings/search";
import searchBaidu from "./keybindings/searchBaidu";
import searchGithub from "./keybindings/searchGithub";
import searchGoogle from "./keybindings/searchGoogle";
import searchStackoverflow from "./keybindings/searchStackoverflow";
import searchWikipedia from "./keybindings/searchWikipedia";
import searchYoutube from "./keybindings/searchYoutube";
// toggleVisualMode / visualLineMode -> engine `v` / `V`
import top from "./keybindings/top";
import undo from "./keybindings/undo";
import up from "./keybindings/up";
import { createPinia } from "pinia";

import { commandList, useCommandStore } from "./stores/command";
import { useEmojiStore } from "@/stores/emoji";
import { useColorStore } from "./stores/color";
import { useSearchStore } from "./stores/search";
import { useMarkStore } from "./stores/mark";

import emoji from "./keybindings/emoji";
import sort from "./keybindings/sort";
import collapseAll from "./keybindings/collapseAll";
import extendAll from "./keybindings/extendAll";
import backgroundColor from "./keybindings/backgroundColor";
import increase from "./keybindings/increase";
import decrease from "./keybindings/decrease";
// cut / cutWord -> engine `x` / `dw` / `d{motion}`
import { SettingSchemaDesc } from "@logseq/libs/dist/LSPlugin.user";
import deleteCurrentAndNextSiblingBlocks from "./keybindings/deleteCurrentAndNextSiblingBlocks";
import deleteCurrentAndPrevSiblingBlocks from "./keybindings/deleteCurrentAndPrevSiblingBlocks";
import openSettings from "./keybindings/openSettings";
import { marks } from "./commands/mark";
import { installVim } from "./vim";

const defineSettings: SettingSchemaDesc[] = [
  {
    key: "showRecentEmojis",
    title: "Show recent emojis by default",
    description: "Show recent emojis by default. Needs window reload.",
    default: false,
    type: "boolean",
  },
  {
    key: "vimEnabled",
    title: "Enable Vim modal editing",
    description:
      "Master switch for the in-textarea modal engine (motions, " +
      "operators, visual mode). When off, editing is plain.",
    default: true,
    type: "boolean",
  },
  {
    key: "vimStartInsert",
    title: "Start editing in Insert mode",
    description:
      "When on, a block edit begins in Insert (press Esc for Normal). " +
      "Advisory — full honouring needs an edit-start signal.",
    default: true,
    type: "boolean",
  },
  {
    key: "vimKeymap",
    title: "Normal-mode key remap (JSON)",
    description:
      'JSON object mapping a pressed key to a canonical key, e.g. ' +
      '{"\\u003b":":"}. Applied in normal/visual/replace. Blank = none.',
    default: "",
    type: "string",
  },
];

logseq.useSettingsSchema(defineSettings);

async function main() {
  // settings
  initSettings();

  // (Removed) vim-shortcuts-highlight style — search no longer injects
  // <mark> nodes into the host DOM; matches use the editor selection API.

  logseq.provideModel({
    async openMarks() {
      const data1 = await logseq.Editor.getCurrentBlock();
      const data2 = await logseq.Editor.getSelectedBlocks();
      console.log("Current block:", data1);
      console.log("Selected blocks:", data2);
      const commandStore = useCommandStore();
      commandStore.hide();
      logseq.showMainUI({
        autoFocus: false,
      });
      marks();
    },
  });

  // Register toolbar icon for marks
  logseq.App.registerUIItem("toolbar", {
    key: "vim-shortcuts-marks",
    template: `
      <a class="button" data-on-click="openMarks" title="Open Marks" style="font-size: 18px">
        <i class="ti ti-bookmark" style=""></i>
      </a>
    `,
  });

  // setup vue
  const app = createApp(App);
  app.use(createPinia());
  app.mount("#app");

  // New in-textarea modal engine (Part C). Additive for now: it owns the
  // editing experience via the input-capture API while the legacy
  // non-editing keybindings below continue to work until they are migrated.
  installVim(logseq);

  // bindings
  number(logseq);

  undo(logseq);
  redo(logseq);

  search(logseq);

  insert(logseq);
  insertBefore(logseq);

  top(logseq);
  bottom(logseq);

  nextSibling(logseq);
  prevSibling(logseq);

  up(logseq);
  down(logseq);

  // left/right/word*/lineEnd/findChar*/repeatCharSearch* -> src/vim engine

  indent(logseq);
  outdent(logseq);

  nextNewBlock(logseq);
  prevNewBlock(logseq);

  deleteCurrentBlock(logseq);
  deleteCurrentAndNextSiblingBlocks(logseq);
  deleteCurrentAndPrevSiblingBlocks(logseq);

  changeCurrentBlock(logseq);

  copyCurrentBlockContent(logseq);
  copyCurrentBlockRef(logseq);

  pasteNext(logseq);
  pastePrev(logseq);

  collapse(logseq);
  extend(logseq);

  collapseAll(logseq);
  extendAll(logseq);

  highlightFocusIn(logseq);
  highlightFocusOut(logseq);

  searchBaidu(logseq);
  searchGithub(logseq);
  searchGoogle(logseq);
  searchStackoverflow(logseq);
  searchWikipedia(logseq);
  searchYoutube(logseq);

  exitEditing(logseq);
  jumpInto(logseq);
  joinNextLine(logseq);

  increase(logseq);
  decrease(logseq);

  // cut/cutWord/replace/toggleVisualMode/visualLineMode -> src/vim engine

  sort(logseq);
  backgroundColor(logseq);
  command(logseq);

  openSettings(logseq);

  // load marks
  await loadMarks();
  const markStore = useMarkStore();
  markStore.reload();

  // reload marks when graph changes
  logseq.App.onCurrentGraphChanged(async () => {
    await loadMarks();
    markStore.reload();
  });

  mark(logseq);

  // setup ui hotkeys
  setHotkeys(logseq);

  const emojiStore = useEmojiStore();
  emojiStore.initPicker();
  emoji(logseq);

  const colorStore = useColorStore();

  const $searchInput = document.querySelector(
    ".search-input input"
  ) as HTMLInputElement;

  const $commandInput = document.querySelector(
    ".command-input input"
  ) as HTMLInputElement;
  const $popper = document.querySelector(
    ".el-autocomplete__popper"
  ) as HTMLElement;
  const $run = document.querySelector(".command-run") as HTMLButtonElement;
  const handleCommandClick = (e) => {
    setTimeout(() => {
      $commandInput && $commandInput.focus();
    }, 100);
    e.stopPropagation();
    return false;
  };

  const handleCommandKeyup = async (e) => {
    const commandStore = useCommandStore();
    if (e.keyCode === 38 || e.code === "ArrowUp") {
      if ($popper.style.display === "none") {
        e.stopPropagation();
        const command = getCommandFromHistoryBack();
        commandStore.setInput(command);
      }
    } else if (e.keyCode === 40 || e.code === "ArrowDown") {
      if ($popper.style.display === "none") {
        const command = getCommandFromHistoryForward();
        e.stopPropagation();
        commandStore.setInput(command);
      }
    } else if (e.keyCode === 27 || e.code === "Escape") {
      e.stopPropagation();
      commandStore.emptyInput();
      hideMainUI();
    } else if (e.keyCode === 13 || e.code === "Enter") {
      e.stopPropagation();
      if ($commandInput && $commandInput.value) {
        $run.click();
      }
    }
    // console.log(e);
  };

  const handleCommandKeydown = (e) => {
    const commandStore = useCommandStore();
    if (e.keyCode === 9 || e.code === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      const keyword = commandStore.input;
      const findCommand = commandList.filter((c) => {
        return c.value.toLowerCase().startsWith(keyword.toLowerCase());
      });

      if (findCommand.length > 0) {
        if (findCommand.length === 1) {
          commandStore.setInput(findCommand[0].value);
        }
      } else {
        // not find
        const splitKeyword = keyword.split(" ");
        if (splitKeyword.length > 1) {
          const lastWord = splitKeyword[splitKeyword.length - 1];
          const subKeyword = splitKeyword[0];

          switch (subKeyword) {
            case "bg":
              const findColor = Object.keys(colorStore.namedColors).filter(
                (color) => color.startsWith(lastWord.toLowerCase())
              );
              if (findColor.length > 0) {
                if (findColor.length === 1) {
                  commandStore.setInput(
                    splitKeyword.slice(0, -1).join(" ") + " " + findColor[0]
                  );
                }
              }
              break;

            case "go":
            case "go!":
              const tokens = [
                "@today",
                "@yesterday",
                "@tomorrow",
                "@prev",
                "@next",
                "@back",
                "@forward",
                "@index",
              ];
              const findLastToken = tokens.filter((token) => {
                return token.toLowerCase().startsWith(lastWord.toLowerCase());
              });
              if (findLastToken.length > 0) {
                if (findLastToken.length === 1) {
                  commandStore.setInput(
                    splitKeyword.slice(0, -1).join(" ") + " " + findLastToken[0]
                  );
                }
              }
              break;
          }
        }
      }
    }
  };

  const handleSearchKeyup = async (e) => {
    const searchStore = useSearchStore();
    if (e.keyCode === 27 || e.code === "Escape") {
      e.stopPropagation();
      searchStore.emptyInput();
      hideMainUI();
    } else if (e.keyCode === 13 || e.code === "Enter") {
      e.stopPropagation();
      const searchStore = useSearchStore();
      searchStore.search(true);
    }
    // console.log(e);
  };

  // (Removed) The global capture-phase keydown listener for f/t character
  // search was a DOM hack into the host document. Character search and all
  // motions/operators now run inside the modal engine (src/vim) via the
  // input-capture API — no global listener required.

  // Global click handler to close UI when clicking outside
  const handleDocumentClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement;

    // Check if click is within the plugin's main UI container
    const isClickInPluginUI = target.closest("#app");

    // Check if click is within any of the UI components that should stay open
    const isClickInSettings = target.closest(".settings-dialog");
    const isClickInHelp = target.closest(".help-dialog");
    const isClickInMarks = target.closest(".vim-shortcuts-marks");
    const isClickInCommand = target.closest(".command-input");
    const isClickInSearch = target.closest(".search-input");
    const isClickInColor = target.closest(".color-picker");
    const isClickInEmoji = target.closest(".emoji-picker");

    // Element Plus components
    const isClickInPopper = target.closest(".el-popper");
    const isClickInDialog = target.closest(".el-dialog");
    const isClickInDialogWrapper = target.closest(".el-overlay");
    const isClickInMessageBox = target.closest(".el-message-box");
    const isClickInButton = target.closest(".el-button");
    const isClickInInput = target.closest(".el-input");
    const isClickInCheckbox = target.closest(".el-checkbox");
    const isClickInTag = target.closest(".el-tag");
    const isClickInTabs = target.closest(".el-tabs");
    const isClickInSelect = target.closest(".el-select");
    const isClickInDropdown = target.closest(".el-dropdown");

    // If click is outside all UI components, hide the main UI
    if (
      !isClickInPluginUI &&
      !isClickInSettings &&
      !isClickInHelp &&
      !isClickInMarks &&
      !isClickInCommand &&
      !isClickInSearch &&
      !isClickInColor &&
      !isClickInEmoji &&
      !isClickInPopper &&
      !isClickInDialog &&
      !isClickInDialogWrapper &&
      !isClickInMessageBox &&
      !isClickInButton &&
      !isClickInInput &&
      !isClickInCheckbox &&
      !isClickInTag &&
      !isClickInTabs &&
      !isClickInSelect &&
      !isClickInDropdown
    ) {
      hideMainUI();
    }
  };

  // Add global click listener
  window.addEventListener("click", handleDocumentClick);

  logseq.on("ui:visible:changed", async ({ visible }) => {
    if (!visible) {
      return;
    }

    setTimeout(() => {
      // add event listeners for input element
      $commandInput &&
        $commandInput.removeEventListener("click", handleCommandClick);
      $commandInput &&
        $commandInput.addEventListener("click", handleCommandClick);

      $commandInput &&
        $commandInput.removeEventListener("keyup", handleCommandKeyup);
      $commandInput &&
        $commandInput.addEventListener("keyup", handleCommandKeyup);

      $commandInput &&
        $commandInput.removeEventListener("keydown", handleCommandKeydown);
      $commandInput &&
        $commandInput.addEventListener("keydown", handleCommandKeydown);

      $searchInput &&
        $searchInput.removeEventListener("keyup", handleSearchKeyup);
      $searchInput && $searchInput.addEventListener("keyup", handleSearchKeyup);
    }, 300);
  });
}

logseq.ready(main).catch(console.error);
