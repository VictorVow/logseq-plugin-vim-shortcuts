import { ILSPluginUser } from "@logseq/libs/dist/LSPlugin";
import {
  debug,
  setNumber,
  getNumber,
  resetNumber,
  beforeActionExecute,
} from "@/common/funcs";

export default (logseq: ILSPluginUser) => {
  for (let n of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    logseq.App.registerCommandPalette(
      {
        key: `vim-shortcut-number-${n}`,
        label: `${n}`,
        keybinding: {
          mode: "non-editing",
          binding: `${n}`,
        },
      },
      async () => {
        // Check before action hook
        if (!beforeActionExecute()) {
          return;
        }

        debug(`${n}`);

        // A leading `0` is the line-start motion, not a count digit. While
        // editing, the modal engine (src/vim) owns `0`; in block-selection
        // it is a no-op here.
        if (n === 0 && getNumber() === 1) {
          return;
        }

        setNumber(n);
      }
    );
  }
};
