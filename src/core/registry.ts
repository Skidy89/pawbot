import type { SocketEvents } from "@skidy89/pawsocket";
import type { Command, CommandContext, ResolvedContext } from "./commands";
import { containsUrl, findUrl, isNullish } from "../utils";
import { requestArgs } from "../pawsocket";
import { logger } from "../logger";
import type { client } from "./socket";

export type EventName = keyof SocketEvents;

export interface EventContext {
  sock: client;
  commands: CommandRegistry;
}

export interface EventHandler<K extends EventName = EventName> {
  event: K;
  handler: (ctx: EventContext, ...args: SocketEvents[K]) => unknown;
}

export type AnyEventHandler = { [K in EventName]: EventHandler<K> }[EventName];

export const attachEvent = <K extends EventName>(
  event: K,
  handler: EventHandler<K>["handler"],
): EventHandler<K> => ({ event, handler });

export class EventRegistry {
  readonly #handlers: AnyEventHandler[] = [];

  constructor(
    readonly commands: CommandRegistry = new CommandRegistry(),
    private readonly onError: (error: unknown, event: EventName) => void = (
      error,
      event,
    ) =>
      logger.reportError(
        `[${event}] ${error instanceof Error ? error.message : String(error)}`,
      ),
  ) {}

  register(...handlers: AnyEventHandler[]): this {
    this.#handlers.push(...handlers);
    return this;
  }

  attach(sock: client): () => void {
    const offs = this.#handlers.map((h) => this.subscribe(sock, h));
    return () => {
      for (const off of offs) {
        off();
      }
    };
  }

  subscribe(sock: client, { event, handler }: AnyEventHandler): () => void {
    const ctx: EventContext = { sock, commands: this.commands };
    const run = async (args: unknown[]) => {
      const result: unknown = Reflect.apply(handler, undefined, [ctx, ...args]);
      await result;
    };
    const listener = (...args: unknown[]) => {
      run(args).catch((error: unknown) => this.onError(error, event));
    };
    sock.on(event, listener);
    return () => void sock.off(event, listener);
  }
}

export interface CommandChecks {
  isOwner(ctx: CommandContext): boolean | Promise<boolean>;
  isAdmin(ctx: CommandContext): boolean | Promise<boolean>;
  isBotAdmin(ctx: CommandContext): boolean | Promise<boolean>;
  isPrimaryBot(ctx: CommandContext): boolean | Promise<boolean>;
  isSocketUser(ctx: CommandContext): boolean | Promise<boolean>;
}

const defaultChecks: CommandChecks = {
  isOwner: () => false,
  isAdmin: () => false,
  isBotAdmin: () => false,
  isPrimaryBot: () => true,
  isSocketUser: () => false,
};

export class CommandRegistry {
  readonly #commands = new Map<string, Command>();
  readonly #aliases = new Map<string, string>();
  readonly #checks: CommandChecks;
  readonly #downloading = new Set<string>();

  constructor(
    guards: Partial<CommandChecks> = {},
    private readonly onError: (error: unknown, command: string) => void = (
      error,
      command,
    ) =>
      logger.reportError(
        `[${command}] ${error instanceof Error ? error.message : String(error)}`,
      ),
  ) {
    this.#checks = {
      isOwner: guards.isOwner ?? defaultChecks.isOwner,
      isAdmin: guards.isAdmin ?? defaultChecks.isAdmin,
      isBotAdmin: guards.isBotAdmin ?? defaultChecks.isBotAdmin,
      isPrimaryBot: guards.isPrimaryBot ?? defaultChecks.isPrimaryBot,
      isSocketUser: guards.isSocketUser ?? defaultChecks.isSocketUser,
    };
  }

  register(...commands: Command[]): this {
    const registered = this.#commands;
    const aliasMap = this.#aliases;
    for (let i = 0; i < commands.length; i++) {
      const command = commands[i];
      if (!command) {
        continue;
      }
      const name = command.name.toLowerCase();
      registered.set(name, command);
      const aliases = command.alias;
      for (let j = 0; j < aliases.length; j++) {
        aliasMap.set(aliases[j]!.toLowerCase(), name);
      }
    }
    return this;
  }

  unregister(name: string): boolean {
    const command = this.get(name);
    if (!command) {
      return false;
    }
    const key = command.name.toLowerCase();
    this.#commands.delete(key);
    const aliasMap = this.#aliases;
    const aliases = command.alias;
    for (let i = 0; i < aliases.length; i++) {
      const alias = aliases[i]!.toLowerCase();
      if (aliasMap.get(alias) === key) {
        aliasMap.delete(alias);
      }
    }
    return true;
  }

  get(name: string): Command | undefined {
    const key = name.toLowerCase();
    return (
      this.#commands.get(key) ??
      this.#commands.get(this.#aliases.get(key) ?? "")
    );
  }

  has(name: string): boolean {
    return this.get(name) !== undefined;
  }

  get size(): number {
    return this.#commands.size;
  }

  [Symbol.iterator](): IterableIterator<Command> {
    return this.#commands.values();
  }

  parse(
    text: string,
  ): { command: Command; name: string; args: string[] } | undefined {
    const [head, ...args] = text.slice(1).trim().split(/\s+/);
    if (isNullish(head)) {
      return;
    }
    const command = this.get(head);
    if (!command) {
      return;
    }
    return { command, name: head.toLowerCase(), args };
  }

  async check(command: Command, ctx: CommandContext): Promise<boolean> {
    const { m, sock } = ctx;
    const guards = this.#checks;
    const language = ctx.user.language ?? "en";

    if (command.isForSocketOnly && !(await guards.isSocketUser(ctx))) {
      return false;
    }

    if (!command.bypassPrimaryBotCheck && !(await guards.isPrimaryBot(ctx))) {
      await sock.sendTextWithLang(m.chat, {
        language,
        key: "CONFIGURE_PRIMARY_BOT",
        args: { prefix: ctx.prefix, jid: sock.jid() },
        opts: { quoted: m },
      });
      return false;
    }

    if (command.isOwnerOnly && !(await guards.isOwner(ctx))) {
      return false;
    }

    if (command.isGroupOnly && !m.isGroup) {
      await sock.sendTextWithLang(m.chat, {
        language,
        key: "GROUP_ONLY",
        opts: { quoted: m },
      });
      return false;
    }
    if (command.needsQuoted && !m.quoted?.message) {
      await sock.sendTextWithLang(m.chat, {
        language,
        key: "QUOTED_ONLY",
        opts: { quoted: m },
      });
      return false;
    }

    if (command.isPrivateOnly && m.isGroup) {
      await sock.sendTextWithLang(m.chat, {
        language,
        key: "PRIVATE_ONLY",
        opts: { quoted: m },
      });
      return false;
    }

    if (command.isAdminOnly && !(await guards.isAdmin(ctx))) {
      await sock.sendTextWithLang(m.chat, {
        language,
        key: "IS_ADMIN_ONLY",
        opts: { quoted: m },
      });
      return false;
    }

    if (command.needBotAdmin && !(await guards.isBotAdmin(ctx))) {
      await sock.sendTextWithLang(m.chat, {
        language,
        key: "IS_BOT_ADMIN",
        opts: { quoted: m },
      });
      return false;
    }

    const mentions = m.mentionedJids.length;

    if (command.needMentions && mentions === 0) {
      await sock.sendTextWithLang(m.chat, {
        language,
        key: "NEED_MENTIONS",
        opts: { quoted: m },
      });
      return false;
    }

    const manyMentions = command.manyMentions;
    if (manyMentions > 0 && mentions < manyMentions) {
      await sock.sendTextWithLang(m.chat, {
        language,
        key: "NEED_MANY_MENTIONS",
        args: { count: String(manyMentions) },
        opts: { quoted: m },
      });
      return false;
    }

    if (command.needsQuery && requestArgs(m.text).query === null) {
      await sock.sendTextWithLang(m.chat, {
        language,
        key: "QUERY_EXAMPLE",
        args: {
          prefix: ctx.prefix,
          command: command.name,
          example: command.needsQuery.example,
        },
        opts: { quoted: m },
      });
      return false;
    }

    const domain = command.requiresDomain.domain;
    if (domain && !containsUrl(m.text, domain)) {
      await sock.sendTextWithLang(m.chat, {
        language,
        key: "DOMAIN_EXAMPLE",
        args: {
          prefix: ctx.prefix,
          command: command.name,
          domain: command.requiresDomain.example || domain,
        },
        opts: { quoted: m },
      });
      return false;
    }

    return true;
  }

  private resolve(command: Command, ctx: CommandContext): ResolvedContext {
    const { m } = ctx;
    const { domain } = command.requiresDomain;
    return {
      sock: ctx.sock,
      m,
      user: ctx.user,
      config: ctx.config,
      group: ctx.group,
      language: ctx.language,
      prefix: ctx.prefix,
      mentionedJids: m.mentionedJids,
      quoted: command.needsQuoted ? m.quoted : undefined,
      query: command.needsQuery
        ? (requestArgs(m.text).query ?? undefined)
        : undefined,
      url: domain ? findUrl(m.text, domain) : undefined,
    };
  }

  async execute(command: Command, ctx: CommandContext): Promise<boolean> {
    try {
      if (!(await this.check(command, ctx))) {
        return false;
      }
      if (command.isLimitedDownload) {
        return await this.onDownload(command, ctx);
      }
      await command.handler(this.resolve(command, ctx));
      return true;
    } catch (error) {
      this.onError(error, command.name);
      return false;
    }
  }

  private async onDownload(
    command: Command,
    ctx: CommandContext,
  ): Promise<boolean> {
    const user = ctx.m.senderJid;
    if (this.#downloading.has(user)) {
      await ctx.sock.sendTextWithLang(ctx.m.chat, {
        language: ctx.user.language ?? "en",
        key: "DOWNLOAD_LIMIT",
        opts: { quoted: ctx.m },
      });
      return false;
    }
    this.#downloading.add(user);
    try {
      await command.handler(this.resolve(command, ctx));
      return true;
    } finally {
      this.#downloading.delete(user);
    }
  }

  async dispatch(text: string, ctx: CommandContext): Promise<boolean> {
    const parsed = this.parse(text);
    if (!parsed) {
      return false;
    }
    return this.execute(parsed.command, ctx);
  }
}
