import { SEARCH_CONFIG } from "./synonyms.ts";

export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function containsAny(text: string, values: string[]): boolean {
  const normalized = ` ${normalizeText(text)} `;
  return values.some((value) =>
    normalized.includes(` ${normalizeText(value)} `)
  );
}

/** Representación de búsqueda: conserva separadores internos de modelos y especificaciones. */
export function normalizeSearchText(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/(\d(?:[\d.]*)?)\s*(tb|gb|mb)\b/g, "$1$2")
    .replace(/[^a-z0-9.\-\s]/g, " ")
    .replace(/(?<![a-z0-9])[.\-]+|[.\-]+(?![a-z0-9])/g, " ")
    .replace(/\s+/g, " ").trim();
}

/** Distancia acotada: nunca se aplica corrección aproximada a códigos que contienen números. */
export function editDistance(left: string, right: string, limit = 2): number {
  if (Math.abs(left.length - right.length) > limit) return limit + 1;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  let beforePrevious: number[] = [];
  for (let row = 1; row <= left.length; row++) {
    const current = [row];
    for (let column = 1; column <= right.length; column++) {
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
      if (
        row > 1 && column > 1 && left[row - 1] === right[column - 2] &&
        left[row - 2] === right[column - 1]
      ) {
        current[column] = Math.min(
          current[column],
          beforePrevious[column - 2] + 1,
        );
      }
    }
    if (Math.min(...current) > limit) return limit + 1;
    beforePrevious = previous;
    previous = current;
  }
  return previous[right.length];
}

export function tokenSimilarity(query: string, candidate: string): number {
  if (query === candidate) return 1;
  if (query === "usb" && /^usb(?:-|[234])/.test(candidate)) {
    return SEARCH_CONFIG.fuzzy.partialScore;
  }
  if (/\d|[.\-]/.test(query) || /\d|[.\-]/.test(candidate)) return 0;
  const singular = (word: string) =>
    word.length > 4 && word.endsWith("s") ? word.slice(0, -1) : word;
  if (singular(query) === singular(candidate)) return 1;
  if (query.length >= 4 && candidate.startsWith(query)) {
    return SEARCH_CONFIG.fuzzy.partialScore;
  }
  if (
    Math.min(query.length, candidate.length) < SEARCH_CONFIG.fuzzy.minimumLength
  ) return 0;
  const limit = Math.min(query.length, candidate.length) >=
      SEARCH_CONFIG.fuzzy.longWordLength
    ? SEARCH_CONFIG.fuzzy.longDistance
    : SEARCH_CONFIG.fuzzy.shortDistance;
  return editDistance(query, candidate, limit) <= limit
    ? SEARCH_CONFIG.fuzzy.score
    : 0;
}
