import { socketManager } from "./core";
import { allEvents } from "./events/registry";
import { allCommands } from "./commands/registry";
socketManager.register(...allEvents).registerCommands(...allCommands);
const w = socketManager.initAll(["mainbot"]);

process.on("SIGINT", async () => {
  if (!Array.isArray(w)) return;
  await Promise.all(
    w.map((s) => {
      if (!s) return;
      s.end();
    }),
  );
  process.exit(0);
});
