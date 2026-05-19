import { ILSPluginUser } from "@logseq/libs/dist/LSPlugin";
import {
  debug,
  getCurrentBlockUUID,
  getSettings,
  beforeActionExecute,
  beforeActionRegister,
} from "@/common/funcs";
import { useSearchStore } from "@/stores/search";

export default (logseq: ILSPluginUser) => {
  // Check if this keybinding is disabled
  if (!beforeActionRegister("searchStackoverflow")) {
    return;
  }

  const settings = getSettings();

  const bindings = Array.isArray(settings.keyBindings.searchStackoverflow)
    ? settings.keyBindings.searchStackoverflow
    : [settings.keyBindings.searchStackoverflow];

  bindings.forEach((binding, index) => {
    logseq.App.registerCommandPalette(
      {
        key: "vim-shortcut-search-stackoverflow-" + index,
        label: "Search in Stackoverflow",
        keybinding: {
          mode: "non-editing",
          binding,
        },
      },
      async () => {
        // Check before action hook
        if (!beforeActionExecute()) {
          return;
        }

        debug("Search in Stackoverflow");

        const searchStore = useSearchStore();
        let searchText = "";

        // Priority 1: the live editor selection (real API, no fake cursor).
        const sel = await logseq.Editor.getEditingSelection();
        if (sel && sel.text) {
          searchText = sel.text;
        }
        // Priority 2: current search query
        else if (searchStore.input) {
          searchText = searchStore.input;
        }
        // Priority 3: Entire block content
        else {
          let blockUUID = await getCurrentBlockUUID();
          if (blockUUID) {
            let block = await logseq.Editor.getBlock(blockUUID);
            if (block?.content) {
              searchText = block.content;
            }
          }
        }

        if (searchText) {
          await logseq.App.openExternalLink(
            `https://stackoverflow.com/search?q=${encodeURIComponent(
              searchText
            )}`
          );
        }
      }
    );
  });
};
