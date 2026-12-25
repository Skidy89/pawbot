import { CharacterAI } from "@skidy89/character_ai";

export function ensureNumber(number: string | number): number {
  if (typeof number === "string") {
    const parsed = parseInt(number, 10);
    if (isNaN(parsed)) {
      throw new Error(`Invalid number: ${number}`);
    }
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
  }
  return number;
}

/** ensure you can be out of bounds of a number */
export function bounded(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

// for sqlite
export function isBoolean(value: number): boolean {
  return value === 1 || value === 0;
}

export function findUrl(text: string, domain: string): string | undefined {
  const expected = domain.toLowerCase();
  return text.match(/https?:\/\/\S+/gi)?.find((url) => {
    const host = url.replace(/^https?:\/\/(www\.)?/i, "").split(/[/?#]/, 1)[0];
    return host?.toLowerCase() === expected;
  });
}

export function containsUrl(text: string, domain: string): boolean {
  return findUrl(text, domain) !== undefined;
}
type Nullish = null | undefined;

export function isNullish(value: unknown): value is Nullish {
  return value === null || value === undefined;
}

export class CharacterAIManager {
  private static instance: CharacterAIManager;
  private characterAI!: CharacterAI;
  constructor() {}
  async authenticate(token: string, webNextToken: string): Promise<void> {
    if (!this.characterAI) {
      this.characterAI = new CharacterAI({ authToken: token, webNextToken });
    }
    await this.characterAI.authenticate();
  }
  get instanceCharacterAI(): CharacterAI {
    if (!this.characterAI) {
      throw new Error(
        "CharacterAI is not initialized. Call authenticate first.",
      );
    }
    return this.characterAI;
  }
  static getInstance(): CharacterAIManager {
    if (!CharacterAIManager.instance) {
      CharacterAIManager.instance = new CharacterAIManager();
    }
    return CharacterAIManager.instance;
  }
}
