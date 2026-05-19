import { ILSPluginUser } from "@logseq/libs/dist/LSPlugin";
import {
  debug,
  getCurrentBlockUUID,
  getSettings,
  writeClipboard,
  beforeActionExecute,
  beforeActionRegister,
} from "@/common/funcs";
// Extract visible content by removing Logseq hidden properties
function extractVisibleContent(content: string): string {
  const lines = content.split("\n");
  const visibleLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Skip property lines (format: key:: value)
    // Properties are always after the first line
    if (i > 0 && /^[a-zA-Z0-9_-]+::\s*.+$/.test(line.trim())) {
      continue;
    }

    visibleLines.push(line);
  }

  return visibleLines.join("\n").trim();
}

export default (logseq: ILSPluginUser) => {
  // Check if this keybinding is disabled
  if (!beforeActionRegister("copyCurrentBlockContent")) {
    return;
  }

  const settings = getSettings();

  const bindings = Array.isArray(settings.keyBindings.copyCurrentBlockContent)
    ? settings.keyBindings.copyCurrentBlockContent
    : [settings.keyBindings.copyCurrentBlockContent];

  bindings.forEach((binding, index) => {
    logseq.App.registerCommandPalette(
      {
        key: "vim-shortcut-copy-current-block-content-" + index,
        label: "Copy current block content",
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

        debug("Copy current block contents");

        let copyText = "";

        // Priority 1: the live editor selection (real API, no fake cursor).
        const sel = await logseq.Editor.getEditingSelection();
        if (sel && sel.text) {
          copyText = sel.text;
        }
        // Priority 2: entire block content (visible lines only).
        else {
          let blockUUID = await getCurrentBlockUUID();
          if (blockUUID) {
            const block = await logseq.Editor.getBlock(blockUUID);
            if (block?.content) {
              copyText = extractVisibleContent(block.content);
            }
          }
        }

        if (copyText) {
          writeClipboard(copyText);
        }
      }
    );
  });
};
