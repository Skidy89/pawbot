import { socketManager } from "./core";
import { allEvents } from "./events/registry";
import { allCommands } from "./commands/registry";
import { db } from "./database";
import { logger } from "./logger";
import { CharacterAIManager, isNullish } from "./utils";
(async () => {
  const { TOKEN, WEB_NEXT_TOKEN } = process.env;
  if (
    isNullish(TOKEN) ||
    TOKEN.trim() === "" ||
    isNullish(WEB_NEXT_TOKEN) ||
    WEB_NEXT_TOKEN.trim() === ""
  ) {
    throw new Error("Missing TOKEN or WEB_NEXT_TOKEN in environment variables");
  }
  const characterAIManager = CharacterAIManager.getInstance();
  await characterAIManager.authenticate(TOKEN, WEB_NEXT_TOKEN);
  await db.connect().catch((err: unknown) => {
    logger.reportError(`Failed to connect to database: ${String(err)}`);
    process.exit(1);
  });
  const ids = await socketManager.checkSessions();
  socketManager.register(...allEvents).registerCommands(...allCommands);
  const w = await socketManager.initAll([
    ...new Set([socketManager.mainId, ...ids]),
  ]);

  const shutdown = async () => {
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
  };
  process.on("SIGINT", () => {
    shutdown().catch((error: unknown) => {
      logger.reportError(`Error during shutdown: ${String(error)}`);
      process.exit(1);
    });
  });
})().catch((error: unknown) => {
  throw new Error(`Error during initialization: ${String(error)}`);
});
