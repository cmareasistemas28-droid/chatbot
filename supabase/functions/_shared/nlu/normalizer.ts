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

/** Clave de sonido para español: equipara b/v, ll/y, c/s/z, k/qu/c, h muda y letras dobles. Solo para comparar. */
export function phoneticKey(word: string): string {
  return word
    .replace(/h/g, "")
    .replace(/qu/g, "k")
    .replace(/gu(?=[ei])/g, "g")
    .replace(/ll/g, "y")
    .replace(/c(?=[ei])/g, "s")
    .replace(/c/g, "k")
    .replace(/z/g, "s")
    .replace(/v/g, "b")
    .replace(/w/g, "u")
    .replace(/g(?=[ei])/g, "j")
    .replace(/(.)\1+/g, "$1");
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
  // Errores de sonido («yave» por «llave», «vocina» por «bocina»), sin contar como dos errores.
  if (
    Math.min(query.length, candidate.length) >= 4 &&
    phoneticKey(query) === phoneticKey(candidate)
  ) return SEARCH_CONFIG.fuzzy.score;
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
