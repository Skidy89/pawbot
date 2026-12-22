import type { SocketEvents } from "@skidy89/pawsocket";
import type { Command, CommandContext } from "./commands";
import { containsUrl } from "../utils";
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
    const offs = this.#handlers.map((h) =>
      this.subscribe(sock, h as unknown as EventHandler),
    );
    return () => {
      for (const off of offs) off();
    };
  }

  subscribe(sock: client, { event, handler }: EventHandler): () => void {
    const ctx: EventContext = { sock, commands: this.commands };
    const listener = async (...args: unknown[]) => {
      try {
        await handler(ctx, ...(args as never));
      } catch (error) {
        this.onError(error, event);
      }
    };
    sock.on(event, listener as never);
    return () => void sock.off(event, listener as never);
  }
}

export interface CommandChecks {
  isOwner(ctx: CommandContext): boolean | Promise<boolean>;
  isAdmin(ctx: CommandContext): boolean | Promise<boolean>;
  isBotAdmin(ctx: CommandContext): boolean | Promise<boolean>;
  isPrimaryBot(ctx: CommandContext): boolean | Promise<boolean>;
  isSocketUser(ctx: CommandContext): boolean | Promise<boolean>;
  canDownload(ctx: CommandContext): boolean | Promise<boolean>;
}

const defaultChecks: CommandChecks = {
  isOwner: () => false,
  isAdmin: () => false,
  isBotAdmin: () => false,
  isPrimaryBot: () => true,
  isSocketUser: () => false,
  canDownload: () => true,
};

export class CommandRegistry {
  readonly #commands = new Map<string, Command>();
  readonly #aliases = new Map<string, string>();
  readonly #checks: CommandChecks;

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
      canDownload: guards.canDownload ?? defaultChecks.canDownload,
    };
  }
  saveChecks(guards: Partial<CommandChecks>) {}

  register(...commands: Command[]): this {
    for (const command of commands) {
      const name = command.name.toLowerCase();
      this.#commands.set(name, command);
      for (const alias of command.alias) {
        this.#aliases.set(alias.toLowerCase(), name);
      }
    }
    return this;
  }

  unregister(name: string): boolean {
    const command = this.get(name);
    if (!command) return false;
    const key = command.name.toLowerCase();
    this.#commands.delete(key);
    for (const alias of command.alias) {
      if (this.#aliases.get(alias.toLowerCase()) === key) {
        this.#aliases.delete(alias.toLowerCase());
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
    if (!head) return;
    const command = this.get(head);
    if (!command) return;
    return { command, name: head.toLowerCase(), args };
  }

  async check(command: Command, ctx: CommandContext): Promise<boolean> {
    const { m } = ctx;
    const guards = this.#checks;

    if (command.isForSocketOnly && !(await guards.isSocketUser(ctx))) {
      //
      return false;
    }

    if (!command.bypassPrimaryBotCheck && !(await guards.isPrimaryBot(ctx))) {
      //
      return false;
    }

    if (command.isOwnerOnly && !(await guards.isOwner(ctx))) {
      //
      return false;
    }

    if (command.isGroupOnly && !m.isGroup) {
      //
      return false;
    }

    if (command.isPrivateOnly && m.isGroup) {
      //
      return false;
    }

    if (command.isAdminOnly && !(await guards.isAdmin(ctx))) {
      //
      return false;
    }

    if (command.needBotAdmin && !(await guards.isBotAdmin(ctx))) {
      //
      return false;
    }

    const mentions = m.mentionedJids?.length ?? 0;

    if (command.needMentions && mentions === 0) {
      //
      return false;
    }

    if (command.manyMentions > 0 && mentions < command.manyMentions) {
      //
      return false;
    }

    if (
      command.requiresDomain.domain &&
      !containsUrl(m.text ?? "", command.requiresDomain.domain)
    ) {
      //
      return false;
    }

    if (command.isLimitedDownload && !(await guards.canDownload(ctx))) {
      //
      return false;
    }

    return true;
  }

  async execute(command: Command, ctx: CommandContext): Promise<boolean> {
    try {
      if (!(await this.check(command, ctx))) return false;
      await command.handler(ctx);
      return true;
    } catch (error) {
      this.onError(error, command.name);
      return false;
    }
  }

  async dispatch(text: string, ctx: CommandContext): Promise<boolean> {
    const parsed = this.parse(text);
    if (!parsed) return false;
    return this.execute(parsed.command, ctx);
  }
}
