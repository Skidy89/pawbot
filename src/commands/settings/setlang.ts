import { defineCommand } from "../../core/commands";
import { getUsers } from "../../database";
import type { Langs } from "../../lang/types";
import { requestArgs } from "../../pawsocket";
import { isNullish } from "../../utils";

export default defineCommand({
  name: "setlang",
  description: "Set the language of the bot",
  async handler({ sock, m, user, prefix }) {
    const { query } = requestArgs(m.text);
    if (isNullish(query) || query === undefined) {
      await sock.sendTextWithLang(m.chat, {
        key: "LANGUAGE_USAGE",
        language: user.language ?? "en",
        args: { prefix },
        opts: { quoted: m },
      });
      return;
    }
    const lang = query.toLowerCase();
    if (!["en", "es"].includes(lang)) {
      await sock.sendTextWithLang(m.chat, {
        key: "LANGUAGE_ERR",
        language: user.language ?? "en",
        args: { language: lang },
        opts: { quoted: m },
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
