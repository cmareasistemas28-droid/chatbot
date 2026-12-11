import type { Category, Product } from "../types.ts";
import {
  editDistance,
  normalizeSearchText,
  tokenSimilarity,
} from "./normalizer.ts";
import {
  FILLER_WORDS,
  PRODUCT_SYNONYMS,
  SEARCH_CONFIG,
  SEARCH_WORDS,
} from "./synonyms.ts";

const aliases = Object.entries(PRODUCT_SYNONYMS).flatMap((
  [canonical, values],
) => values.map((value) => ({ canonical, value })))
  .sort((a, b) => b.value.length - a.value.length);

export function canonicalText(value: string): string {
  let text = ` ${normalizeSearchText(value)} `;
  for (const { canonical, value: alias } of aliases) {
    text = text.replaceAll(` ${normalizeSearchText(alias)} `, ` ${canonical} `);
  }
  return text.trim();
}

export function importantTerms(message: string): string[] {
  const controls = [
    "muestrame",
    "categorias",
    "clases",
    "subclases",
    "quiero",
    "deseo",
    "necesito",
    "tienen",
    "tienes",
    "tiene",
    "venden",
    "listar",
    "buscando",
  ];
  return [
    ...new Set(
      canonicalText(message).split(" ").filter((token) =>
        token && !FILLER_WORDS.has(token) &&
        !controls.some((word) =>
          tokenSimilarity(token, word) === SEARCH_CONFIG.fuzzy.score
        )
      ),
    ),
  ];
}

export function capacities(text: string): string[] {
  return [
    ...new Set(
      normalizeSearchText(text).match(/\b\d+(?:\.\d+)?(?:tb|gb|mb)\b/g) ?? [],
    ),
  ];
}

/** Términos de producto sin equivalencias de tipos, marcas ni categorías. */
// Solo alias de una palabra: las frases («disco solido») se conservan tal cual en nombres.
const singleWordAliases = new Map(
  aliases.filter((alias) => !normalizeSearchText(alias.value).includes(" "))
    .map((alias) => [normalizeSearchText(alias.value), alias.canonical]),
);

// Alias exacto o con un error de escritura («ratno» por «raton»).
function canonicalToken(token: string): string {
  return singleWordAliases.get(token) ??
    [...singleWordAliases].find(([alias]) =>
      tokenSimilarity(token, alias) === SEARCH_CONFIG.fuzzy.score
    )?.[1] ?? token;
}

export function nameQueryTerms(message: string): string[] {
  const controls = [
    ...SEARCH_WORDS,
    "muestrame",
    "categorias",
    "clases",
    "subclases",
    "listar",
  ];
  return [
    ...new Set(
      normalizeSearchText(message).split(" ").map(canonicalToken).filter((
        token,
      ) =>
        token && !FILLER_WORDS.has(token) &&
        !controls.some((word) =>
          tokenSimilarity(token, word) === SEARCH_CONFIG.fuzzy.score
        )
      ),
    ),
  ];
}

/** Prefijos y errores de letras; las cifras de modelos nunca se aproximan. */
export function nameTokenSimilarity(query: string, candidate: string): number {
  if (query === candidate) return 1;
  const compact = (value: string) => value.replace(/[.\-]/g, "");
  if (compact(query).length >= 2 && compact(query) === compact(candidate)) {
    return 0.9;
  }
  const candidateNumbers: string[] = candidate.match(/\d+(?:\.\d+)?/g) ?? [];
  const queryNumbers: string[] = query.match(/\d+(?:\.\d+)?/g) ?? [];
  if (/^\d+$/.test(query) && candidateNumbers.includes(query)) return 0.8;
  if (query.length >= 3 && candidate.startsWith(query)) {
    if (/\d$/.test(query) && /^\d/.test(candidate.slice(query.length))) {
      return 0;
    }
    if (
      queryNumbers.some((number, index) => candidateNumbers[index] !== number)
    ) return 0;
    return 0.8;
  }
  if (/\d|[.\-]/.test(query) || /\d|[.\-]/.test(candidate)) return 0;
  const singular = (value: string) =>
    value.length >= 4 && value.endsWith("s") ? value.slice(0, -1) : value;
  if (singular(query) === singular(candidate)) return 1;
  if (query.length >= 4 && candidate.includes(query)) return 0.72;
  if (Math.min(query.length, candidate.length) < 4) return 0;
  return tokenSimilarity(query, candidate) || (
    Math.min(query.length, candidate.length) === 4 &&
      editDistance(query, candidate, 1) <= 1
      ? SEARCH_CONFIG.fuzzy.score
      : 0
  );
}

function nameTokens(name: string): string[] {
  const tokens = normalizeSearchText(name).split(" ").filter(Boolean);
  // También compara separaciones tipográficas, por ejemplo RTX4060 / RTX 4060.
  return [
    ...new Set([
      ...tokens,
      ...tokens.slice(0, -1).map((token, index) => token + tokens[index + 1]),
    ]),
  ];
}

export interface SearchEntities {
  terms: string[];
  capacities: string[];
  models: string[];
}

/** Aísla la solicitud del relato consultando únicamente nombres del catálogo. */
export function productQueryTerms(
  message: string,
  products: Product[],
): string[] {
  const terms = nameQueryTerms(message);
  const text = normalizeSearchText(message);
  const boundary =
    /\b(?:para|porque|ya que|puesto que|aunque|pero|ademas|por favor|muchas gracias|me podrias|me puedes|me pueden|me confirmas|me confirman)\b/;
  const isRequest = (value: string) =>
    value.split(" ").some((token) =>
      SEARCH_WORDS.some((word) =>
        tokenSimilarity(token, word) >= SEARCH_CONFIG.fuzzy.score
      )
    );
  if (
    terms.length <= SEARCH_CONFIG.maximumQueryTerms && !boundary.test(text) &&
    !(terms.length > 4 && isRequest(text))
  ) return terms;
  const catalogNames = products.filter((product) => product.active !== false)
    .map((product) => nameTokens(product.name));
  // Palabras como «para» también pueden formar parte del nombre real.
  if (
    terms.length <= SEARCH_CONFIG.maximumQueryTerms &&
    catalogNames.some((tokens) =>
      terms.every((term) =>
        tokens.some((token) => nameTokenSimilarity(term, token) > 0)
      )
    )
  ) return terms;
  const vocabulary = [...new Set(catalogNames.flat())];
  const isNameTerm = (term: string) =>
    vocabulary.some((token) => nameTokenSimilarity(term, token) > 0);
  const segments = text.split(boundary).map((segment) => ({
    text: segment,
    terms: nameQueryTerms(segment),
  }));
  const requests = segments.filter((segment) => isRequest(segment.text));
  const segment = requests.find((segment) => segment.terms.some(isNameTerm)) ??
    requests[0] ?? segments.find((segment) => segment.terms.length);
  if (!segment?.terms.some(isNameTerm)) return terms;
  let focus = segment.terms;
  const words = segment.text.split(" ");
  for (let index = 0; index < words.length; index++) {
    if (!SEARCH_WORDS.includes(words[index])) continue;
    const suffix = nameQueryTerms(words.slice(index + 1).join(" "));
    if (suffix.some(isNameTerm)) focus = suffix;
  }
  focus = focus.slice(focus.findIndex(isNameTerm));
  const requested = focus.length <= 4 ? focus : focus.filter(isNameTerm);
  const constraints = terms.filter((term) => /\d/.test(term));
  for (
    const attribute of text.matchAll(
      /\b(?:marca|modelo)\s+([^,;]+?)(?=\b(?:para|porque|pero|aunque|por favor)\b|$)/g,
    )
  ) {
    constraints.push(...nameQueryTerms(attribute[1]).slice(0, 2));
  }
  return [...new Set([...requested, ...constraints])];
}

export function extractEntities(
  message: string,
  products: Product[],
): SearchEntities {
  const terms = productQueryTerms(message, products);
  const names = products.filter((product) => product.active !== false).flatMap((
    product,
  ) => nameTokens(product.name));
  return {
    terms,
    capacities: capacities(terms.join(" ")),
    models: terms.filter((term) =>
      /\d/.test(term) && !capacities(term).length &&
      names.some((token) => nameTokenSimilarity(term, token) > 0)
    ),
  };
}

export interface ProductMatch {
  product: Product;
  score: number;
  specific: boolean;
}

/** Toda identificación y relevancia proviene del nombre original, nunca de otros atributos. */
export function searchProducts(
  message: string,
  products: Product[],
): { entities: SearchEntities; matches: ProductMatch[] } {
  const entities = extractEntities(message, products);
  const terms = entities.terms;
  if (!terms.length || terms.length > SEARCH_CONFIG.maximumQueryTerms) {
    return { entities, matches: [] };
  }
  const weights = SEARCH_CONFIG.weights;
  const matches: ProductMatch[] = [];
  for (const product of products) {
    if (product.active === false) continue;
    const tokens = nameTokens(product.name);
    const similarities = terms.map((term) =>
      Math.max(0, ...tokens.map((token) => nameTokenSimilarity(term, token)))
    );
    if (similarities.some((similarity) => similarity === 0)) continue;
    const exact = similarities.filter((similarity) => similarity === 1).length;
    const partial = similarities.filter((similarity) =>
      similarity > SEARCH_CONFIG.fuzzy.score && similarity < 1
    ).reduce((sum, value) => sum + value, 0);
    const fuzzy = similarities.filter((similarity) =>
      similarity === SEARCH_CONFIG.fuzzy.score
    ).length;
    const models = entities.models.filter((term) =>
      tokens.some((token) =>
        nameTokenSimilarity(term, token) > 0
      )
    ).length;
    const fullName = nameQueryTerms(product.name);
    const exactName = fullName.length === terms.length &&
      fullName.every((term) => terms.includes(term));
    const general = terms.length /
      Math.max(terms.length, new Set(fullName).size);
    matches.push({
      product,
      score: exact * weights.exactTerm +
        (exact > 1 ? exact * weights.multipleTerms : 0) +
        models * weights.model + partial * weights.partialTerm +
        fuzzy * weights.fuzzyTerm +
        (exactName ? weights.exactName : 0) + general,
      specific: exactName || models > 0 ||
        terms.length >= 2 && terms.some((term) => /\d/.test(term)) ||
        terms.length >= 3 && exact > 0,
    });
  }
  // Empates conservan el orden recibido, sin usar marcas, IDs ni precios para clasificar.
  matches.sort((a, b) => b.score - a.score);
  return { entities, matches };
}

export interface CategoryMatch {
  category: Category;
  path: Category[];
  score: number;
}
export function searchCategories(
  message: string,
  categories: Category[],
  depth?: number,
): CategoryMatch[] {
  const terms = importantTerms(message);
  if (!terms.length) return [];
  const matches: CategoryMatch[] = [];
  const visit = (nodes: Category[], path: Category[]) => {
    for (const category of nodes) {
      if (category.active === false) continue;
      const current = [...path, category];
      const tokens = canonicalText(category.name).split(" ");
      const scores = terms.map((term) =>
        Math.max(0, ...tokens.map((token) => tokenSimilarity(term, token)))
      );
      if (
        (!depth || current.length === depth) &&
        scores.every((score) => score > 0)
      ) {
        matches.push({
          category,
          path: current,
          score: scores.reduce((sum, score) => sum + score, 0),
        });
      }
      visit(category.subcategories ?? [], current);
    }
  };
  visit(categories, []);
  return matches.sort((a, b) => b.score - a.score);
}
