import { logger } from "../logger";
import type { Lang, Langs } from "./types";
import { loadLangs } from "@skidy89/ssl.js";
import path from "node:path";

const LANGS_DIR = path.join(process.cwd(), "lang");

let cachedLangs: Langs | null = null;

export function getLangsCached(): Langs {
  if (cachedLangs) return cachedLangs;
  cachedLangs = loadLangs(LANGS_DIR) as Langs;
  return cachedLangs;
}

export type ExtractPlaceholders<T extends string> =
  T extends `${string}{${infer P}}${infer Rest}`
    ? P | ExtractPlaceholders<Rest>
    : never;

export type FmtLang = <T extends string, P extends ExtractPlaceholders<T>>(
  text: T,
  args: Record<P, string>,
) => string;


export type LangArgs<K extends keyof Lang> = Lang[K] extends (
  args: infer A,
) => string
  ? [args: A]
  : [args?: Record<string, string>];

export type SupportedLangs = keyof Langs;

export function fmt_lang<K extends keyof Lang>(
  langf: SupportedLangs,
  key: K,
  ...[args]: LangArgs<K>
): string {
  const langs = getLangsCached();
  let entry = langs[langf as keyof Langs]?.[key];

  if (!entry) {
    logger.reportError(`Language "${langf}" not found, falling back to "en"`);
    entry = langs["en"][key];
  }

  const m: string = entry as unknown as string;
  /* eslint-disable */
  if (!args || m.indexOf("{") === -1) return m;
  return fmt_langs(m, args ?? {});
}
export const fmt_langs: FmtLang = (text, args): string => {
  const firstBrace = text.indexOf("{");
  if (firstBrace === -1) return text;

  let result = "";
  let i = 0;
  const len = text.length;

  while (i < len) {
    const start = text.indexOf("{", i);
    if (start === -1) {
      result += text.slice(i);
      break;
    }
    if (start > i) {
      result += text.slice(i, start);
    }
    const end = text.indexOf("}", start + 1);
    if (end === -1) {
      result += text.slice(start);
      break;
    }
    const key = text.slice(start + 1, end);
    result += (args as Record<string, string>)[key] ?? `{${key}}`;
    i = end + 1;
  }
  return result;
};
