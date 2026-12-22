import { attachEvent } from "../core";
import { logger } from "../logger";
import { msmsg } from "../pawsocket";
const prefix_charcodes = new Set([46, 33, 47, 35]);
export default attachEvent("message", async ({ sock, commands }, message) => {
  const m = msmsg(message, sock);
  if (!m) return;
  const text = m.text || "";
  if (text.length === 0) return;
  logger.log(`Received message from ${m.chat} of ${m.senderJid}: ${m.text}`);
  if (!prefix_charcodes.has(text.charCodeAt(0))) return;
  await commands.dispatch(text, {
    sock,
    m,
    user: m.senderJid ?? "",
    config: sock.config,
    group: m.chat,
  });
});
