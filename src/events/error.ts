import { attachEvent, socketManager } from "../core";
import { logger } from "../logger";

const UNLINKED = new Set([
  "Stream error: device_removed",
  "Stream error: 401",
  "Login refused: 401",
]);

export default attachEvent("error", async ({ sock }, error) => {
  const id = String(sock.config.id);
  logger.reportError(`[session ${id}] ${error.message}`);
  if (!UNLINKED.has(error.message) || !sock.auth.creds.me) {
    return;
  }
  await socketManager.removeSession(id);
  logger.log(`[session ${id}] unlinked, deleted session`);
  if (id === socketManager.mainId) {
    await socketManager.init(id);
  }
});
