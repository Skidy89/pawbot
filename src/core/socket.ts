import {
  jidNormalizedUser,
  Socket,
  type SendMessageOpts,
  type SocketConfig,
} from "@skidy89/pawsocket";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { CommandRegistry, EventRegistry } from "./registry";
import type { Command } from "./commands";
import type { Lang } from "../lang/types";
import { fmt_lang, type LangArgs, type SupportedLangs } from "../lang";
import type { ParsedMessage } from "../pawsocket";

const SESSIONS_DIR = "./sessions";

export function jidType(jid: string): "@s.whatsapp.net" | "@lid" {
  return jid.length === 14 || jid.length >= 15 ? "@lid" : "@s.whatsapp.net";
}
function withMentions(text?: string | null): string[] {
  if (!text) return [];

  const found = text.match(/@([0-9]{5,16}|0)/g);
  if (!found) return [];

  const mentions: string[] = [];
  for (let i = 0; i < found.length; i++) {
    const user = String(found[i]).slice(1);
    mentions.push(`${user}${jidType(user)}`);
  }

  return mentions;
}
class Client extends Socket {
  private getLang<K extends keyof Lang>(
    language: SupportedLangs,
    key: K,
    ...args: LangArgs<K>
  ) {
    return fmt_lang(language, key, ...args);
  }
  jid() {
    if (!this.auth.creds.me?.id) throw new Error("Socket not connected");
    return jidNormalizedUser(this.auth.creds.me?.id);
  }
  async sendText(jid: string, text: string, opts?: SendMessageOpts) {
    const mentions = withMentions(text);
    return this.sendMessage(
      jid,
      { text, mentions },
      {
        waitForAck: opts?.waitForAck || false,
        quoted: opts?.quoted || undefined,
        messageId: opts?.messageId || undefined,
      },
    );
  }
  async sendTextWithLang<K extends keyof Lang>(
    jid: string,
    {
      language,
      key,
      args,
      opts,
    }: {
      language: SupportedLangs;
      key: K;
      opts?: SendMessageOpts;
    } & (LangArgs<K> extends [infer A]
      ? { args: A }
      : { args?: Record<string, string> }),
  ) {
    const text = this.getLang(language, key, ...([args] as LangArgs<K>));
    return this.sendText(jid, text, opts);
  }
  reply(m: ParsedMessage, text: string) {
    return this.sendText(m.chat, text, { quoted: m });
  }
}

function makeSocket(options: SocketConfig) {
  return new Client(options);
}
export type client = Client;

class SocketManager {
  private sockets: Map<string, client> = new Map();
  private events: EventRegistry;
  readonly commands: CommandRegistry;
  constructor() {
    this.sockets = new Map();
    this.commands = new CommandRegistry();
    this.events = new EventRegistry(this.commands);
  }
  async init(id: string) {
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
    await socket.connect();
    return socket;
  }
  async initAll(ids: string[]) {
    return Promise.all(ids.map((id) => this.init(id)));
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
