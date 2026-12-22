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

export class Dispatcher {
  static handlers: {
    [K in keyof Events]: Set<(data: Events[K]) => void | Promise<void>>;
  } = {
    "session.qr": new Set(),
    "session.open": new Set(),
  };

  static on<K extends keyof Events>(
    event: K,
    fn: (data: Events[K]) => void | Promise<void>,
  ) {
    this.handlers[event].add(fn);
  }
  static once<K extends keyof Events>(event: K, fn: (data: Events[K]) => void) {
    const wrapper = (data: Events[K]) => {
      this.off(event, wrapper);
      fn(data);
    };

    this.on(event, wrapper);
  }

  static off<K extends keyof Events>(
    event: K,
    fn: (data: Events[K]) => void | Promise<void>,
  ) {
    this.handlers[event].delete(fn);
  }

  static emit<K extends keyof Events>(event: K, data: Events[K]) {
    const handlers = this.handlers[event];

    if (!handlers?.size) return;

    for (const fn of handlers) {
      queueMicrotask(() => {
        try {
          const result = fn(data);

          if (result instanceof Promise) {
            result.catch((err) => logger.reportError(`[${event}] err`));
          }
        } catch (err) {
          logger.reportError(`[${event}] ${err}`);
        }
      });
    }
  }
}
