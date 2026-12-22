import type { Socket, SocketEvents } from "@skidy89/pawsocket";

export type EventName = keyof SocketEvents;

export interface EventHandler<K extends EventName = EventName> {
  event: K;
  handler: (sock: Socket, ...args: SocketEvents[K]) => unknown;
}

export type AnyEventHandler = { [K in EventName]: EventHandler<K> }[EventName];

export const attachEvent = <K extends EventName>(
  event: K,
  handler: EventHandler<K>["handler"],
): EventHandler<K> => ({ event, handler });

export class EventRegistry {
  readonly #handlers: AnyEventHandler[] = [];

  constructor(
    private readonly onError: (error: unknown, event: EventName) => void = (
      error,
      event,
    ) =>
      reportError(
        `[${event}] ${error instanceof Error ? error.message : String(error)}`,
      ),
  ) {}

  register(...handlers: AnyEventHandler[]): this {
    this.#handlers.push(...handlers);
    return this;
  }

  attach(sock: Socket): () => void {
    const offs = this.#handlers.map((h) =>
      this.subscribe(sock, h as unknown as EventHandler),
    );
    return () => {
      for (const off of offs) off();
    };
  }

  subscribe(sock: Socket, { event, handler }: EventHandler): () => void {
    const listener = async (...args: unknown[]) => {
      try {
        await handler(sock, ...(args as never));
      } catch (error) {
        this.onError(error, event);
      }
    };
    sock.on(event, listener as never);
    return () => void sock.off(event, listener as never);
  }
}
