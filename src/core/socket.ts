import {
  jidDecode,
  jidNormalizedUser,
  normalizeMessageContent,
  proto,
  Socket,
  type MessageOpts,
  type SendMessageOpts,
  type SocketConfig,
} from "@skidy89/pawsocket";
import { mkdirSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { groupGuards } from "./guards";
import { CommandRegistry, EventRegistry } from "./registry";
import type { Command } from "./commands";
import type { Lang } from "../lang/types";
import { translate, type LangArgs, type SupportedLangs } from "../lang";
import { getContentType, type ParsedMessage } from "../pawsocket";
import { isNullish } from "../utils";
import { logger } from "../logger";

const SESSIONS_DIR = "./sessions";

export function subbotId(jid: string): string {
  return jidDecode(jid)?.user ?? jid;
}
export function isSubbotId(id: string): boolean {
  return /^\d+$/.test(id);
}

export function jidType(jid: string): "@s.whatsapp.net" | "@lid" {
  return jid.length === 14 || jid.length >= 15 ? "@lid" : "@s.whatsapp.net";
}
function withMentions(text?: string | null): string[] {
  if (isNullish(text)) {
    return [];
  }

  const found = text.match(/@([0-9]{5,16}|0)/g);
  if (!found) {
    return [];
  }

  const mentions: string[] = [];
  for (let i = 0; i < found.length; i++) {
    const user = String(found[i]).slice(1);
    mentions.push(`${user}${jidType(user)}`);
  }

  return mentions;
}
class Client extends Socket {
  jid() {
    if (!this.auth.creds.me?.id) {
      throw new Error("Socket not connected");
    }
    return jidNormalizedUser(this.auth.creds.me?.id);
  }
  async sendText(jid: string, text: string, opts?: SendMessageOpts) {
    const mentions = withMentions(text);
    return this.sendMessage(
      jid,
      { text, mentions },
      {
        waitForAck: opts?.waitForAck ?? false,
        quoted: opts?.quoted ?? undefined,
        messageId: opts?.messageId ?? undefined,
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
    const text = translate(language, key, args);
    return this.sendText(jid, text, opts);
  }
  async reply(m: ParsedMessage, text: string) {
    return this.sendText(m.chat, text, { quoted: m });
  }
  async resendMessage(
    jid: string,
    message: proto.Message,
    { mentions, ...opts }: MessageOpts & { mentions?: string[] } = {},
  ) {
    const copy = proto.Message.decode(proto.Message.encode(message).finish());
    copy.messageContextInfo = undefined;

    const content = normalizeMessageContent(copy) ?? copy;
    let type = getContentType(content);
    if (type === "conversation") {
      content.extendedTextMessage = { text: content.conversation };
      content.conversation = undefined;
      type = "extendedTextMessage";
    }
    const inner = type && content[type];
    if (!inner || typeof inner !== "object") {
      throw new Error("Cannot resend a message without content");
    }
    const target: object = inner;
    const part: { contextInfo?: proto.ContextInfo } = target;
    part.contextInfo = {
      mentionedJid: mentions ?? [],
      isForwarded: true,
      forwardingScore: (part.contextInfo?.forwardingScore ?? 0) + 1,
    };
    return this.relayMessage(jid, copy, opts);
  }
}

function makeSocket(options: SocketConfig) {
  return new Client(options);
}
export type client = Client;

class SocketManager {
  readonly mainId = "mainbot";
  private readonly removing = new Set<string>();
  private readonly sockets: Map<string, client> = new Map();
  private readonly events: EventRegistry;
  readonly commands: CommandRegistry;
  constructor() {
    this.sockets = new Map();
    this.commands = new CommandRegistry(groupGuards);
    this.events = new EventRegistry(this.commands);
  }
  getSession(id: string) {
    return this.sockets.get(id);
  }
  async init(id: string) {
    if (this.sockets.has(id)) {
      return this.sockets.get(id);
    }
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
  /** closes a session for good and deletes its credentials */
  async removeSession(id: string): Promise<void> {
    const socket = this.sockets.get(id);
    if (!socket || this.removing.has(id)) {
      return;
    }
    this.removing.add(id);
    try {
      await socket.end();
      const file = join(SESSIONS_DIR, `session.${id}.db`);
      const opts = { force: true, maxRetries: 10, retryDelay: 100 };
      await Promise.all(
        ["", "-wal", "-shm"].map(async (suffix) => rm(file + suffix, opts)),
      );
    } finally {
      this.sockets.delete(id);
      this.removing.delete(id);
    }
  }
  async checkSessions(): Promise<string[]> {
    mkdirSync(SESSIONS_DIR, { recursive: true });
    const files = await readdir(SESSIONS_DIR);
    return files.flatMap(
      (file) => file.match(/^session\.(.+)\.db$/)?.[1] ?? [],
    );
  }
  async initAll(ids: string[]) {
    return Promise.all(
      ids.map(async (id) =>
        this.init(id).catch((error: unknown) => {
          logger.reportError(`[session ${id}] ${String(error)}`);
          return undefined;
        }),
      ),
    );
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
