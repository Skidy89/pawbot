import { attachEvent } from "../core";
import { logger } from "../logger";

export default attachEvent("message", async (sock, message) => {
  logger.log(`Received message: ${message}`);
});
