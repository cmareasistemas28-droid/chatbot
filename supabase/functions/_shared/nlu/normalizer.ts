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
  const normalized = normalizeText(text);
  return values.some((value) => normalized.includes(normalizeText(value)));
}
