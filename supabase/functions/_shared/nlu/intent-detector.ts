import type { Category, DetectionResult, Product } from "../types.ts";
import {
  containsAny,
  editDistance,
  normalizeText,
  tokenSimilarity,
} from "./normalizer.ts";
import { canonicalText, importantTerms } from "./catalog-search.ts";
import {
  CATEGORY_WORDS,
  CHEAP_WORDS,
  EXPENSIVE_WORDS,
  GREETING_WORDS,
  LIST_WORDS,
  MORE_WORDS,
  PAYMENT_CHANNEL_WORDS,
  PAYMENT_METHOD_PHRASES,
  PAYMENT_REQUEST_WORDS,
  PRICE_WORDS,
  PRODUCT_SYNONYMS,
  PRODUCT_WORDS,
  SEARCH_CONFIG,
  SEARCH_WORDS,
  STOCK_WORDS,
} from "./synonyms.ts";

const lexicon = [
  ...CATEGORY_WORDS,
  ...LIST_WORDS,
  ...SEARCH_WORDS,
  ...PRICE_WORDS,
  ...STOCK_WORDS,
  ...PAYMENT_METHOD_PHRASES,
  ...PAYMENT_CHANNEL_WORDS,
  ...PAYMENT_REQUEST_WORDS,
  "pagar",
  "abonar",
  "transferir",
  "manera",
  "maneras",
  "clases",
  "subclases",
]
  .flatMap((word) => normalizeText(word).split(" "));

function catalogNameMentioned(message: string, names: string[]): boolean {
  const text = normalizeText(message);
  const textTokens = new Set(
    text.split(" ").filter((token) => token.length >= 4),
  );
  return names.some((name) => {
    const normalizedName = normalizeText(name);
    if (normalizedName.length >= 3 && text.includes(normalizedName)) {
      return true;
    }
    return normalizedName.split(" ").some((token) =>
      token.length >= 4 && textTokens.has(token)
    );
  });
}

function normalizeIntentText(message: string): string {
  return normalizeText(message).split(" ").map((token) => {
    if (token.length < 5 || /\d/.test(token) || lexicon.includes(token)) {
      return token;
    }
    return lexicon.find((word) =>
      tokenSimilarity(token, word) === SEARCH_CONFIG.fuzzy.score
    ) ?? token;
  }).join(" ");
}

export function isExplicitProductSearch(message: string): boolean {
  return !/\b(?:pedido|pedidos|dni|ruc)\b/.test(normalizeIntentText(message)) &&
    detectIntent(message).intent === "SEARCH_PRODUCT" &&
    containsAny(normalizeIntentText(message), SEARCH_WORDS) &&
    importantTerms(message).length > 0;
}

export function detectIntent(
  message: string,
  categories: Category[] = [],
  products: Product[] = [],
): DetectionResult {
  const text = normalizeIntentText(message);
  if (!text) return { intent: "UNKNOWN", confidence: 0 };
  const paymentQuestion = containsAny(text, PAYMENT_METHOD_PHRASES) ||
    containsAny(text, [
        "metodo",
        "metodos",
        "medio",
        "medios",
        "forma",
        "formas",
        "opciones",
      ]) && /\b(?:pago|pagos|pagar)\b/.test(text) ||
    /\b(?:como|donde|con que|de que forma|de que manera)\b.*\b(?:pagar|pago|paga|abonar|depositar|transferir)\b/
      .test(text) ||
    containsAny(text, PAYMENT_CHANNEL_WORDS) &&
      containsAny(text, PAYMENT_REQUEST_WORDS) ||
    ["pago", "pagar", ...PAYMENT_CHANNEL_WORDS].includes(text);
  // Las afirmaciones de pago y la captura/documento siguen su flujo de recepción.
  if (
    paymentQuestion &&
    !/\b(?:pague|pagado|verificado|verifico|aprobado|adjunto|adjunte|captura)\b/
      .test(normalizeText(message))
  ) {
    return { intent: "PAYMENT_METHODS", confidence: 0.98 };
  }
  if (
    text === "consultar productos" ||
    /^(?:1 )?explorar productos y comprar$/.test(text)
  ) {
    return { intent: "LIST_CATEGORIES", confidence: 0.99 };
  }
  const terms = importantTerms(message);
  // Palabras de saludo sueltas (sin «que» ni «tal», para no confundir «que precio tiene»); tolera errores como «hoal».
  const greetingTokens = GREETING_WORDS.flatMap((greeting) =>
    normalizeText(greeting).split(" ")
  ).filter((token) => token !== "que" && token !== "tal");
  // Un error de escritura: letra cambiada o sobrante, o dos letras intercambiadas («hoal»).
  const isGreetingToken = (token: string) =>
    greetingTokens.some((word) =>
      token === word ||
      (word.length >= 4 && token.length >= 4 && token[0] === word[0] &&
        (editDistance(token, word, 1) <= 1 ||
          [...token].sort().join("") === [...word].sort().join("")))
    );
  // «que tal» solo cuenta como frase completa.
  const hasQueTal = /\bque tal\b/.test(normalizeText(message));
  const words = normalizeText(message).replace(/\bque tal\b/g, " ").split(" ")
    .filter(Boolean);
  if (
    (hasQueTal || words.some(isGreetingToken)) &&
    !importantTerms(words.filter((token) => !isGreetingToken(token)).join(" "))
      .length
  ) return { intent: "GREETING", confidence: 0.99 };
  if (containsAny(text, MORE_WORDS) && !terms.length) {
    return { intent: "SHOW_MORE", confidence: 0.98 };
  }
  if (containsAny(text, CHEAP_WORDS)) {
    return { intent: "CHEAPEST_PRODUCT", confidence: 0.94 };
  }
  if (containsAny(text, EXPENSIVE_WORDS)) {
    return { intent: "MOST_EXPENSIVE_PRODUCT", confidence: 0.94 };
  }
  if (containsAny(text, STOCK_WORDS)) {
    return { intent: "CHECK_STOCK", confidence: 0.93 };
  }
  if (containsAny(text, PRICE_WORDS)) {
    return { intent: "CHECK_PRICE", confidence: 0.93 };
  }

  const mentionsCategories = containsAny(text, CATEGORY_WORDS);
  const mentionsProducts = containsAny(text, PRODUCT_WORDS);
  const hasListWord = containsAny(text, LIST_WORDS);
  const hasSearchWord = containsAny(text, SEARCH_WORDS);
  const categoryMentioned = catalogNameMentioned(
    text,
    categories.map((category) => category.name),
  );
  const productMentioned = catalogNameMentioned(
    text,
    products.map((product) => product.name),
  );

  if (
    mentionsProducts &&
    /\b(?:esta|este|esa|ese) (?:categoria|clase|subclase)\b/.test(text)
  ) return { intent: "LIST_PRODUCTS", confidence: 0.98 };

  if (
    containsAny(text, ["subclase", "subclases"]) ||
    text.includes("opciones") && text.includes("dentro") &&
      containsAny(text, ["clase", "esta clase"])
  ) return { intent: "LIST_SUBCLASSES", confidence: 0.98 };
  if (
    containsAny(text, ["clase", "clases"]) ||
    text.includes("opciones") && text.includes("dentro") && mentionsCategories
  ) return { intent: "LIST_CLASSES", confidence: 0.98 };

  if (
    mentionsCategories &&
    (!terms.length || hasListWord || hasSearchWord || text === "categorias" ||
      text === "categoria" || text.includes("tipo de producto") ||
      text.includes("tipos de productos"))
  ) {
    return { intent: "LIST_CATEGORIES", confidence: 0.99 };
  }
  if (mentionsProducts && hasListWord) {
    return { intent: "LIST_PRODUCTS", confidence: 0.98 };
  }
  if (categoryMentioned && (hasSearchWord || hasListWord || text.length > 3)) {
    return { intent: "SEARCH_CATEGORY", confidence: 0.91 };
  }
  if (productMentioned || hasSearchWord) {
    return {
      intent: "SEARCH_PRODUCT",
      confidence: productMentioned ? 0.9 : 0.72,
    };
  }
  if (text === "productos" || text === "catalogo" || text === "catalog") {
    return { intent: "LIST_PRODUCTS", confidence: 0.95 };
  }
  if (
    terms.length &&
    (hasListWord ||
      /[a-z]+[.\-]?\d|\d+(?:tb|gb|mb)/.test(canonicalText(message)) ||
      Object.keys(PRODUCT_SYNONYMS).some((word) =>
        ` ${canonicalText(message)} `.includes(` ${word} `)
      ))
  ) return { intent: "SEARCH_PRODUCT", confidence: 0.8 };
  return { intent: "UNKNOWN", confidence: 0.2 };
}
