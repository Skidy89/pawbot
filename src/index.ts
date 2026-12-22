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

  socketManager.register(...allEvents).registerCommands(...allCommands);
  const w = await socketManager.initAll(["mainbot"]);

  process.on("SIGINT", async () => {
    if (!Array.isArray(w)) return;
    await Promise.all(
      w.map((s) => {
        if (!s) return;
        db.disconnect();
        s.end();
      }),
    );
    process.exit(0);
  });
})().catch((error) => {
  throw new Error(`Error during initialization: ${error}`);
});
