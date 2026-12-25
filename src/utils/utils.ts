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

export function containsUrl(text: string, domain: string): boolean {
  const normalizedText = text.toLowerCase();
  const normalizedDomain = domain.toLowerCase();
  let offset = 0;

  while (offset < normalizedText.length) {
    const start = normalizedText.indexOf("http", offset);
    if (start < 0) {
      return false;
    }

    let hostStart = start + 4;
    if (normalizedText.startsWith("s://", hostStart)) {
      hostStart += 4;
    } else if (normalizedText.startsWith("://", hostStart)) {
      hostStart += 3;
    } else {
      offset = start + 1;
      continue;
    }

    if (normalizedText.startsWith("www.", hostStart)) {
      hostStart += 4;
    }
    let hostEnd = hostStart;
    while (
      hostEnd < normalizedText.length &&
      !"/?# \t\r\n".includes(normalizedText[hostEnd] ?? "")
    ) {
      hostEnd++;
    }
    if (normalizedText.slice(hostStart, hostEnd) === normalizedDomain) {
      return true;
    }
    offset = hostEnd;
  }
  return false;
}
type Nullish = null | undefined;

export function isNullish(value: unknown): value is Nullish {
  return value === null || value === undefined;
}
