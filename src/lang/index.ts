import { logger } from "../logger";
import { isNullish } from "../utils";
import type { Lang, Langs } from "./types";
import { loadLangs } from "@skidy89/ssl.js";
import path from "node:path";

const LANGS_DIR = path.join(process.cwd(), "lang");

type LangTable = Map<string, string>;

let cachedLangs: Map<string, LangTable> | null = null;

function copyTable(source: unknown): LangTable {
  const table: LangTable = new Map();
  if (typeof source !== "object" || source === null) {
    return table;
  }
  const entries = Object.entries(source);
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry) {
      continue;
    }
    const value: unknown = entry[1];
    if (typeof value === "string") {
      table.set(entry[0], value);
    }
  }
  return table;
}

export function getLangsCached(): Map<string, LangTable> {
  if (cachedLangs) {
    return cachedLangs;
  }
  const tables = new Map<string, LangTable>();
  const entries = Object.entries(loadLangs(LANGS_DIR));
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry) {
      continue;
    }
    tables.set(entry[0], copyTable(entry[1]));
  }
  cachedLangs = tables;
  return tables;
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

export function isSupportedLang(lang: string): lang is SupportedLangs {
  return lang === "en" || lang === "es";
}

export function fmt_lang<K extends keyof Lang>(
  langf: SupportedLangs,
  key: K,
  ...[args]: LangArgs<K>
): string {
  return translate(langf, key, args);
}

export function translate(
  langf: SupportedLangs,
  key: keyof Lang,
  args?: unknown,
): string {
  const langs = getLangsCached();
  let m = langs.get(langf)?.get(key);

  if (isNullish(m)) {
    logger.reportError(`Language "${langf}" not found, falling back to "en"`);
    m = langs.get("en")?.get(key) ?? "";
  }

  if (!args || !m.includes("{")) {
    return m;
  }
  return fmt_langs(m, args);
}
export const fmt_langs: FmtLang = (text, args): string => {
  const firstBrace = text.indexOf("{");
  if (firstBrace === -1) {
    return text;
  }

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
