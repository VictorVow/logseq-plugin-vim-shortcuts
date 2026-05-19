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
  if (!beforeActionRegister("insert")) {
    return;
  }

  const settings = getSettings();

  const bindings = Array.isArray(settings.keyBindings.insert)
    ? settings.keyBindings.insert
    : [settings.keyBindings.insert];

  bindings.forEach((binding, index) => {
    // Determine if this binding has shift modifier (uppercase)
    const isUpperCase = binding.toLowerCase().includes("shift+");
    const key = binding; // Use the actual binding as the key

    logseq.App.registerCommandPalette(
      {
        key: "vim-shortcut-insert-" + index,
        label: isUpperCase
          ? `Enter insert mode at line end (${binding})`
          : `Enter insert mode after cursor (${binding}) or match end if searching`,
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

        debug(`Insert (${key})`);

        let blockUUID = await getCurrentBlockUUID();
        if (blockUUID) {
          const searchStore = useSearchStore();
          const currentMatch = searchStore.getCurrentMatch();

          if (isUpperCase) {
            // Uppercase (shift) - enter edit at line end (Vim `A`-ish).
            const block = await logseq.Editor.getBlock(blockUUID);
            if (block) {
              await logseq.Editor.editBlock(blockUUID, {
                pos: block.content.length,
              });
            }
          } else if (
            currentMatch &&
            currentMatch.uuid === blockUUID &&
            searchStore.input
          ) {
            // Jump-to-search-match then edit at the end of the match.
            await logseq.Editor.editBlock(blockUUID, {
              pos: currentMatch.matchOffset + searchStore.input.length,
            });
          } else {
            // Default: enter edit mode. The modal engine (src/vim) governs
            // mode from here (starts in insert; Esc -> normal).
            await logseq.Editor.editBlock(blockUUID);
          }
        }
      }
    );
  });
};
