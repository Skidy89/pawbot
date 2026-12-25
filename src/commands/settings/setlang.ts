import { defineCommand } from "../../core/commands";
import { getUsers } from "../../database";
import { isSupportedLang } from "../../lang";

export default defineCommand({
  name: "setlang",
  description: "Set the language of the bot",
  needsQuery: { example: "en | es" },
  async handler({ sock, m, user, query }) {
    const lang = query.toLowerCase();
    if (!isSupportedLang(lang)) {
      await sock.sendTextWithLang(m.chat, {
        key: "LANGUAGE_ERR",
        language: user.language ?? "en",
        args: { language: lang },
        opts: { quoted: m },
      });
      return;
    }
    user.language = lang;
    getUsers.insert(user);
    await sock.sendTextWithLang(m.chat, {
      key: "LANGUAGE_SET",
      language: lang,
      args: { language: lang },
    });
  },
});
