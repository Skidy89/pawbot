import { defineCommand } from "../core/commands";
import { getUsers } from "../database";
import type { Langs } from "../lang/types";
import { requestArgs } from "../pawsocket";

export default defineCommand({
  name: "setlang",
  description: "Set the language of the bot",
  async handler({ sock, m, user }) {
    const { query } = requestArgs(m.text);
    if (!query) {
      // todo: remove placeholder
      await sock.sendTextWithLang(m.chat, {
        key: "LANGUAGE_ERR",
        language: "en",
        args: { language: "en" },
      });
      return;
    }
    const lang = query.toLowerCase();
    if (!["en", "es"].includes(lang)) {
      await sock.sendTextWithLang(m.chat, {
        key: "LANGUAGE_ERR",
        language: "en",
        args: { language: "en" },
      });
      return;
    }
    user.language = lang as keyof Langs;
    getUsers.insert(user);
    await sock.sendTextWithLang(m.chat, {
      key: "LANGUAGE_SET",
      language: lang as keyof Langs,
      args: { language: lang },
    });
  },
});
