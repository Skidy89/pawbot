import { logger } from "../logger";
import type { client } from "./socket";

interface Events {
  "session.qr": {
    id: string;
    qr: string;
    sock?: client;
    attempts?: number;
  };

  "session.open": {
    id: string;
    jid?: string;
  };
}

type Handler<K extends keyof Events> = (
  data: Events[K],
) => void | Promise<void>;
type AnyHandler = Handler<keyof Events>;

const handlers = new Map<keyof Events, Set<AnyHandler>>([
  ["session.qr", new Set()],
  ["session.open", new Set()],
]);

function handlersOf<K extends keyof Events>(
  event: K,
): Set<Handler<K>> | undefined {
  return handlers.get(event);
}

export class Dispatcher {
  static on<K extends keyof Events>(event: K, fn: Handler<K>) {
    handlersOf(event)?.add(fn);
    return void 0;
  }
  static once<K extends keyof Events>(event: K, fn: Handler<K>): () => void {
    const wrapper = (data: Events[K]) => {
      this.off(event, wrapper);
      return fn(data);
    };

    this.on(event, wrapper);
    return () => this.off(event, wrapper);
  }

  static off<K extends keyof Events>(event: K, fn: Handler<K>) {
    handlersOf(event)?.delete(fn);
  }

  static emit<K extends keyof Events>(event: K, data: Events[K]) {
    const set = handlersOf(event);

    if (!set?.size) {
      return;
    }

    for (const fn of set) {
      queueMicrotask(() => {
        try {
          const result = fn(data);

          if (result instanceof Promise) {
            result.catch((err: unknown) =>
              logger.reportError(
                `[${event}] ${err instanceof Error ? err.message : String(err)}`,
              ),
            );
          }
        } catch (err) {
          logger.reportError(
            `[${event}] ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      });
    }
  }
}
