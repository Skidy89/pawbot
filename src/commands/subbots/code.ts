import { Dispatcher, socketManager, subbotId } from "../../core";
import { defineCommand } from "../../core/commands";
import { isNullish } from "../../utils";
const timeout: Map<string, NodeJS.Timeout> = new Map();

export default defineCommand({
  name: "code",
  description: "be a subbot!",
  async handler({ sock, m, user, prefix, language }) {
    const id = subbotId(user.id);
    const existing = socketManager.getSession(id);
    if (existing) {
      await sock.sendTextWithLang(m.chat, {
        language: language,
        key: "SUBBOT_ALREADY_EXISTS",
        opts: { quoted: m },
      });
      return;
    }
    const timeoutId = timeout.get(m.senderJid);
    if (timeoutId) {
      return sock.sendTextWithLang(m.chat, {
        language: language,
        key: "SUBBOT_TIMEOUT_WAIT",
        opts: { quoted: m },
      });
    }
    await sock.sendTextWithLang(m.chat, {
      language: language,
      key: "SUBBOT_INSTRUCTIONS",
      opts: { quoted: m },
    });
    const d = await socketManager.init(id);
    const onQr = async () => {
      try {
        const code = await d?.requestPairingCode(m.senderJid);
        if (isNullish(code)) {
          await sock.sendTextWithLang(m.chat, {
            language: language,
            key: "ERR",
            args: { error: "query failed" },
            opts: { quoted: m },
          });
          return;
        }
        await Bun.sleep(5000);
        await sock.reply(m, code);
      } catch (error) {
        await sock.sendTextWithLang(m.chat, {
          language: language,
          key: "ERR",
          args: { error: String(error) },
          opts: { quoted: m },
        });
      }
    };
    const onOpen = async () => {
      Dispatcher.off("session.qr", onQr);
      await sock.sendTextWithLang(m.chat, {
        language: language,
        key: "SUBBOT_CONNECTED",
        args: { prefix: prefix || "$" },
        opts: { quoted: m },
      });
      return void 0;
    };
    Dispatcher.on("session.qr", onQr);
    Dispatcher.once("session.open", onOpen);
    // 60s
    const t = setTimeout(async () => {
      if (d?.auth.creds.me?.id) {
        clearTimeout(timeout.get(m.senderJid));
        timeout.delete(m.senderJid);
        return;
      }
      clearTimeout(timeout.get(m.senderJid));
      timeout.delete(m.senderJid);
      Dispatcher.off("session.qr", onQr);
      Dispatcher.off("session.open", onOpen);
      await sock.sendTextWithLang(m.chat, {
        language: language,
        key: "SUBBOT_TIMEOUT",
        opts: { quoted: m },
      });
    }, 60000);
    timeout.set(m.senderJid, t);
  },
});
