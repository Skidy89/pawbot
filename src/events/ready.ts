import { isPnJid } from "@skidy89/pawsocket";
import { attachEvent, Dispatcher } from "../core";
import { logger } from "../logger";

export default attachEvent("ready", async ({ sock }) => {
  if (isPnJid(sock.config.id)) {
    Dispatcher.emit("session.open", {
      id: sock.config.id!,
      jid: sock.auth.creds.me?.id,
    });
    return;
  }
  logger.log(`Connected as ${sock.auth.creds.me?.id}`);
});
