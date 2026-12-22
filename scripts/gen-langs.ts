#!/usr/bin/env bun
import { mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";

type LangEntry = {
  key: string;
  value: string;
  sourceHash?: string;
  markerStart?: number;
  start: number;
  end: number;
};

type TranslatorOptions = {
  source: string;
  destination: string;
  from?: string;
  to?: string;
  write?: boolean;
  force?: boolean;
  skipKeys?: string[];
  providers?: TranslationProvider[];
};

interface TranslationProvider {
  readonly name: string;
  translate(text: string, from: string, to: string): Promise<string>;
}

class HttpError extends Error {
  constructor(
    readonly provider: string,
    readonly status: number,
  ) {
    super(`${provider} responded with HTTP ${status}`);
  }
}

const REQUEST_TIMEOUT = 15_000;

async function fetchJson(provider: string, url: URL | string): Promise<any> {
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
  });

  if (!response.ok) throw new HttpError(provider, response.status);

  return response.json();
}

class GoogleProvider implements TranslationProvider {
  readonly name = "Google Translate";

  async translate(text: string, from: string, to: string): Promise<string> {
    const url = new URL("https://translate.googleapis.com/translate_a/single");
    url.search = new URLSearchParams({
      client: "gtx",
      sl: from,
      tl: to,
      dt: "t",
      q: text,
    }).toString();

    const data = await fetchJson(this.name, url);

    return Array.isArray(data?.[0])
      ? (data[0] as [string | null][]).map((part) => part[0] ?? "").join("")
      : "";
  }
}

class GoogleDictProvider implements TranslationProvider {
  readonly name = "Google Dict (clients5)";

  async translate(text: string, from: string, to: string): Promise<string> {
    const url = new URL("https://clients5.google.com/translate_a/t");
    url.search = new URLSearchParams({
      client: "dict-chrome-ex",
      sl: from,
      tl: to,
      q: text,
    }).toString();

    const data = await fetchJson(this.name, url);
    const first = Array.isArray(data) ? data[0] : undefined;

    if (typeof first === "string") return first;
    if (Array.isArray(first) && typeof first[0] === "string") return first[0];

    return "";
  }
}

class MyMemoryProvider implements TranslationProvider {
  readonly name = "MyMemory";

  async translate(text: string, from: string, to: string): Promise<string> {
    const url = new URL("https://api.mymemory.translated.net/get");
    url.search = new URLSearchParams({
      q: text,
      langpair: `${from}|${to}`,
    }).toString();

    const data = await fetchJson(this.name, url);
    const status = Number(data?.responseStatus);

    if (status !== 200) throw new HttpError(this.name, status || 500);

    return typeof data?.responseData?.translatedText === "string"
      ? data.responseData.translatedText
      : "";
  }
}

class LangTranslator {
  static readonly PLACEHOLDER_PATTERN = /\{[^{}\r\n]+\}/g;
  static readonly REQUEST_DELAY = 1_100;
  static readonly MAX_RETRIES = 3;

  private readonly source: string;
  private readonly destination: string;
  private readonly from: string;
  private readonly to: string;
  private readonly write: boolean;
  private readonly force: boolean;
  private readonly skipKeys: Set<string>;
  private readonly providers: TranslationProvider[];

  constructor(options: TranslatorOptions) {
    this.source = resolve(options.source);
    this.destination = resolve(options.destination);
    this.from = options.from ?? "es";
    this.to = options.to ?? "en";
    this.write = options.write ?? false;
    this.force = options.force ?? false;
    this.skipKeys = new Set(options.skipKeys ?? []);
    this.providers = options.providers ?? [
      new GoogleProvider(),
      new GoogleDictProvider(),
      new MyMemoryProvider(),
    ];
  }

  static fromArgv(argv: string[]): LangTranslator {
    const paths = argv.filter((argument) => !argument.startsWith("--"));
    const option = (name: string) =>
      argv.find((argument) => argument.startsWith(`--${name}=`))?.split("=")[1];

    return new LangTranslator({
      source: paths[0] ?? "lang/es.lang",
      destination: paths[1] ?? "lang/en.lang",
      from: option("from"),
      to: option("to"),
      write: argv.includes("--write"),
      force: argv.includes("--force"),
      skipKeys: ["CHAR_PROMPT"],
    });
  }

  static parseEntries(content: string): LangEntry[] {
    const lines = content.split(/\r?\n/);
    const entries: LangEntry[] = [];
    const closes = (line: string) =>
      line.endsWith('"') && !line.endsWith('\\"');

    for (let index = 0; index < lines.length; index++) {
      const start = lines[index].match(/^([A-Za-z0-9_]+)="(.*)$/);

      if (!start) continue;

      const [, key, firstValue] = start;
      const marker = lines[index - 1]?.match(
        /^\/\/ @source-hash ([A-Za-z0-9_]+) ([a-f0-9]{64})$/,
      );
      const hasValidMarker = marker?.[1] === key;

      const entry: LangEntry = {
        key,
        sourceHash: hasValidMarker ? marker[2] : undefined,
        markerStart: hasValidMarker ? index - 1 : undefined,
        start: index,
        end: index,
        value: closes(firstValue) ? firstValue.slice(0, -1) : firstValue,
      };

      if (!closes(firstValue)) {
        const valueLines = [firstValue];

        while (++index < lines.length) {
          valueLines.push(lines[index]);
          if (closes(lines[index])) break;
        }

        entry.end = index;
        entry.value = valueLines.join("\n").slice(0, -1);
      }

      entry.value = LangTranslator.unescape(entry.value);
      entries.push(entry);
    }

    return entries;
  }

  static hash(value: string): string {
    return createHash("sha256").update(value, "utf8").digest("hex");
  }

  static escape(value: string): string {
    return value.replaceAll('"', '\\"');
  }

  static unescape(value: string): string {
    return value.replaceAll('\\"', '"');
  }

  static decodeHtml(value: string): string {
    return value
      .replaceAll("&quot;", '"')
      .replaceAll("&#39;", "'")
      .replaceAll("&amp;", "&")
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">");
  }

  private static protectPlaceholders(value: string) {
    const placeholders: string[] = [];
    const protectedValue = value.replace(
      LangTranslator.PLACEHOLDER_PATTERN,
      (placeholder) => {
        placeholders.push(placeholder);
        return `__LANG_PLACEHOLDER_${placeholders.length - 1}__`;
      },
    );

    return { placeholders, protectedValue };
  }

  private static restorePlaceholders(
    value: string,
    placeholders: string[],
  ): string | undefined {
    const intact = placeholders.every((_, index) =>
      value.includes(`__LANG_PLACEHOLDER_${index}__`),
    );

    if (!intact) return undefined;

    return placeholders.reduce(
      (result, placeholder, index) =>
        result.replaceAll(`__LANG_PLACEHOLDER_${index}__`, placeholder),
      value,
    );
  }

  private static sleep(ms: number) {
    return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
  }

  private async callProvider(
    provider: TranslationProvider,
    text: string,
  ): Promise<string> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await provider.translate(text, this.from, this.to);
      } catch (error) {
        const retryable =
          error instanceof HttpError &&
          (error.status === 429 || error.status >= 500);

        if (!retryable || attempt >= LangTranslator.MAX_RETRIES) throw error;

        await LangTranslator.sleep(
          LangTranslator.REQUEST_DELAY * (attempt + 2),
        );
      }
    }
  }

  async translate(value: string, key: string): Promise<string> {
    const { placeholders, protectedValue } =
      LangTranslator.protectPlaceholders(value);
    const failures: string[] = [];

    for (const provider of this.providers) {
      try {
        const raw = await this.callProvider(provider, protectedValue);

        if (!raw) {
          failures.push(`${provider.name}: empty response`);
          continue;
        }

        const restored = LangTranslator.restorePlaceholders(
          LangTranslator.decodeHtml(raw),
          placeholders,
        );

        if (restored === undefined) {
          failures.push(`${provider.name}: altered the placeholders`);
          continue;
        }

        if (provider !== this.providers[0]) {
          process.stderr.write(`  ↳ translated with ${provider.name}\n`);
        }

        return restored;
      } catch (error) {
        failures.push(
          `${provider.name}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    throw new Error(
      `Could not translate ${key}:\n  - ${failures.join("\n  - ")}`,
    );
  }

  private static replaceEntry(
    lines: string[],
    entry: LangEntry,
    value: string,
    hash: string,
  ) {
    const start = entry.markerStart ?? entry.start;

    lines.splice(
      start,
      entry.end - start + 1,
      `// @source-hash ${entry.key} ${hash}`,
      `${entry.key}="${LangTranslator.escape(value)}"`,
    );
  }

  private buildContent(
    content: string,
    sourceEntries: LangEntry[],
    existingEntries: LangEntry[],
    translations: string[],
  ): string {
    const lines = content.split(/\r?\n/);
    const existingByKey = new Map(
      existingEntries.map((entry) => [entry.key, entry]),
    );
    const replacements: { entry: LangEntry; value: string; hash: string }[] =
      [];

    for (const [index, sourceEntry] of sourceEntries.entries()) {
      if (this.skipKeys.has(sourceEntry.key)) continue;

      const existing = existingByKey.get(sourceEntry.key);

      if (!existing) continue;

      replacements.push({
        entry: existing,
        value: translations[index],
        hash: LangTranslator.hash(sourceEntry.value),
      });
    }

    replacements
      .sort((a, b) => b.entry.start - a.entry.start)
      .forEach(({ entry, value, hash }) =>
        LangTranslator.replaceEntry(lines, entry, value, hash),
      );

    const missing = sourceEntries
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => !existingByKey.has(entry.key));

    if (missing.length > 0) {
      while (lines.length > 0 && lines.at(-1) === "") lines.pop();

      if (lines.length > 0) lines.push("");

      for (const { entry, index } of missing) {
        lines.push(
          `// @source-hash ${entry.key} ${LangTranslator.hash(entry.value)}`,
          `${entry.key}="${LangTranslator.escape(translations[index])}"`,
          "",
        );
      }

      while (lines.length > 1 && lines.at(-1) === "" && lines.at(-2) === "") {
        lines.pop();
      }
    }

    return lines.join("\n");
  }

  private async readDestination(): Promise<string> {
    try {
      return await readFile(this.destination, "utf8");
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return "";
      }
      throw error;
    }
  }

  private async writeAtomic(content: string): Promise<void> {
    const temporaryDirectory = await mkdtemp(
      resolve(dirname(this.destination), ".lang-"),
    );
    const temporaryFile = resolve(temporaryDirectory, "out.lang");

    try {
      await writeFile(temporaryFile, content, "utf8");
      await rm(this.destination, { force: true });
      await rename(temporaryFile, this.destination);
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }
  }

  async run(): Promise<void> {
    console.log(`Source:      ${this.source}`);
    console.log(`Destination: ${this.destination}`);
    console.log(`Languages:   ${this.from} → ${this.to}`);
    console.log(`Mode:        ${this.write ? "WRITE" : "PREVIEW"}`);
    console.log(`Force:       ${this.force ? "YES" : "NO"}`);
    console.log(
      `Providers:   ${this.providers.map((p) => p.name).join(" → ")}`,
    );
    console.log("");

    const sourceEntries = LangTranslator.parseEntries(
      await readFile(this.source, "utf8"),
    );

    if (sourceEntries.length === 0) {
      throw new Error(`No keys found in ${this.source}`);
    }

    const destinationContent = await this.readDestination();
    const existingEntries = LangTranslator.parseEntries(destinationContent);
    const existingByKey = new Map(
      existingEntries.map((entry) => [entry.key, entry]),
    );

    const translations: string[] = [];
    let translatedCount = 0;
    let skippedCount = 0;
    let newCount = 0;

    for (const [index, entry] of sourceEntries.entries()) {
      const progress = `[${index + 1}/${sourceEntries.length}] ${entry.key}`;
      const existing = existingByKey.get(entry.key);

      if (this.skipKeys.has(entry.key)) {
        translations.push(existing?.value ?? entry.value);
        skippedCount++;
        continue;
      }

      if (
        !this.force &&
        existing?.sourceHash === LangTranslator.hash(entry.value)
      ) {
        process.stderr.write(`${progress} (skipped)\n`);
        translations.push(existing.value);
        skippedCount++;
        continue;
      }

      if (!existing) newCount++;

      process.stderr.write(`${progress}\n`);
      translations.push(await this.translate(entry.value, entry.key));
      translatedCount++;

      await LangTranslator.sleep(LangTranslator.REQUEST_DELAY);
    }

    const result = this.buildContent(
      destinationContent,
      sourceEntries,
      existingEntries,
      translations,
    );

    console.log("");
    console.log(`Translated: ${translatedCount}`);
    console.log(`Skipped:    ${skippedCount}`);
    console.log(`New:        ${newCount}`);
    console.log("");

    if (!this.write) {
      process.stdout.write(result);
      return;
    }

    await this.writeAtomic(result);
    console.log(`Translation written to ${this.destination}`);
  }
}

LangTranslator.fromArgv(process.argv.slice(2))
  .run()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
