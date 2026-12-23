import { attachEvent, Dispatcher, isSubbotId } from "../core";
import { logger } from "../logger";

export default attachEvent("ready", async ({ sock }) => {
  const id = String(sock.config.id ?? "");
  const me = sock.auth.creds.me;
  const jid = me ? String(me.id) : undefined;
  if (isSubbotId(id)) {
    Dispatcher.emit("session.open", { id, jid });
    return;
  }
  logger.log(`Connected as ${jid}`);
});
