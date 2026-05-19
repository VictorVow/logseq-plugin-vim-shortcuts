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
  if (!beforeActionRegister("insertBefore")) {
    return;
  }

  const settings = getSettings();

  const bindings = Array.isArray(settings.keyBindings.insertBefore)
    ? settings.keyBindings.insertBefore
    : [settings.keyBindings.insertBefore];

  bindings.forEach((binding, index) => {
    // Determine if this binding has shift modifier (uppercase)
    const isUpperCase = binding.toLowerCase().includes("shift+");
    const key = binding; // Use the actual binding as the key

    logseq.App.registerCommandPalette(
      {
        key: "vim-shortcut-insert-before-" + index,
        label: isUpperCase
          ? `Enter insert mode at line start (${binding})`
          : `Enter insert mode before cursor (${binding}) or match start if searching`,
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

        debug(`Insert before (${key})`);

        let blockUUID = await getCurrentBlockUUID();
        if (blockUUID) {
          const searchStore = useSearchStore();

          if (isUpperCase) {
            // Uppercase (shift) - enter edit at line start (Vim `I`-ish).
            await logseq.Editor.editBlock(blockUUID, { pos: 0 });
          } else {
            const currentMatch = searchStore.getCurrentMatch();
            if (
              currentMatch &&
              currentMatch.uuid === blockUUID &&
              searchStore.input
            ) {
              // Jump-to-search-match then edit at the match start.
              await logseq.Editor.editBlock(blockUUID, {
                pos: currentMatch.matchOffset,
              });
            } else {
              // Default: enter edit mode (engine governs from here).
              await logseq.Editor.editBlock(blockUUID);
            }
          }
        }
      }
    );
  });
};
