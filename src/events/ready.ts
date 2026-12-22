import { isPnJid } from "@skidy89/pawsocket";
import { attachEvent, Dispatcher } from "../core";
import { logger } from "../logger";

export default attachEvent("ready", async ({ sock }) => {
  const id = String(sock.config.id ?? "");
  const me = sock.auth.creds.me;
  const jid = me ? String(me.id) : undefined;
  if (isPnJid(id)) {
    Dispatcher.emit("session.open", { id, jid });
    return;
  }
  logger.log(`Connected as ${jid}`);
});
