import { makeSocket } from "@skidy89/pawsocket";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { CommandRegistry, EventRegistry } from "./registry";
import type { Command } from "./commands";

const SESSIONS_DIR = "./sessions";

export type client = ReturnType<typeof makeSocket>;

class SocketManager {
  private sockets: Map<string, client> = new Map();
  private events: EventRegistry;
  readonly commands: CommandRegistry;
  constructor() {
    this.sockets = new Map();
    this.commands = new CommandRegistry();
    this.events = new EventRegistry(this.commands);
  }
  init(id: string) {
    if (this.sockets.has(id)) return this.sockets.get(id);
    mkdirSync(SESSIONS_DIR, { recursive: true });
    const socket = makeSocket({
      authType: "sqlite",
      // pawsocket inserts the id before the extension: sessions/session.<id>.db
      authPath: join(SESSIONS_DIR, "session.db"),
      id,
      features: [
        "BatchedWrites",
        "BetterReconnect",
        "OptimalCache",
        "CleanSocket",
        "EagerOffline",
      ],
    });
    this.events.attach(socket);
    this.sockets.set(id, socket);
    socket.connect();
    return socket;
  }
  initAll(ids: string[]) {
    return ids.map((id) => this.init(id));
  }
  register(...handlers: Parameters<EventRegistry["register"]>) {
    this.events.register(...handlers);
    return this;
  }
  registerCommands(...commands: Command[]) {
    this.commands.register(...commands);
    return this;
  }
}

export const socketManager = new SocketManager();
