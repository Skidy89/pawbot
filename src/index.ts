import { socketManager } from "./core";
import { allEvents } from "./events/registry";
import { allCommands } from "./commands/registry";
import { db } from "./database";
import { logger } from "./logger";
(async () => {
  await db.connect().catch((err) => {
    logger.reportError(`Failed to connect to database: ${err}`);
    process.exit(1);
  });
  const ids = await socketManager.checkSessions();
  socketManager.register(...allEvents).registerCommands(...allCommands);
  const w = await socketManager.initAll(ids.length ? ids : ["mainbot"]);

  process.on("SIGINT", async () => {
    if (!Array.isArray(w)) {
      return;
    }
    await Promise.all(
      w.map(async (s) => {
        if (!s) {
          return;
        }
        db.disconnect();
        await s.end();
      }),
    );
    process.exit(0);
  });
})().catch((error: unknown) => {
  throw new Error(`Error during initialization: ${String(error)}`);
});
