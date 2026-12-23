import { defineCommand } from "../../core/commands";
import { fmt_lang } from "../../lang";

export default defineCommand({
  name: "ping",
  description: "Check if the bot is alive",
  async handler({ sock, m }) {
    const d = Date.now();
    const msg = await sock.sendMessage(
      m.chat,
      { text: "ping!" },
      { waitForAck: true, quoted: m },
    );
    const latency = Date.now() - d;
    await sock.editMessage(m.chat, msg.key, {
      extendedTextMessage: {
        text: fmt_lang("en", "PING", { ms: String(latency) }),
      },
    });
  },
});
