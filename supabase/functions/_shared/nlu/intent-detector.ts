import type { Category, DetectionResult, Product } from "../types.ts";
import { containsAny, normalizeText } from "./normalizer.ts";
import {
  CATEGORY_WORDS, CHEAP_WORDS, EXPENSIVE_WORDS, GREETING_WORDS, LIST_WORDS,
  MORE_WORDS, PRICE_WORDS, PRODUCT_WORDS, SEARCH_WORDS, STOCK_WORDS,
} from "./synonyms.ts";

function catalogNameMentioned(message: string, names: string[]): boolean {
  const text = normalizeText(message);
  const textTokens = new Set(text.split(" ").filter((token) => token.length >= 4));
  return names.some((name) => {
    const normalizedName = normalizeText(name);
    if (normalizedName.length >= 3 && text.includes(normalizedName)) return true;
    return normalizedName.split(" ").some((token) => token.length >= 4 && textTokens.has(token));
  });
}

export function detectIntent(message: string, categories: Category[] = [], products: Product[] = []): DetectionResult {
  const text = normalizeText(message);
  if (!text) return { intent: "UNKNOWN", confidence: 0 };
  if (containsAny(text, GREETING_WORDS) && text.split(" ").length <= 5) return { intent: "GREETING", confidence: 0.99 };
  if (containsAny(text, MORE_WORDS)) return { intent: "SHOW_MORE", confidence: 0.98 };
  if (containsAny(text, CHEAP_WORDS)) return { intent: "CHEAPEST_PRODUCT", confidence: 0.94 };
  if (containsAny(text, EXPENSIVE_WORDS)) return { intent: "MOST_EXPENSIVE_PRODUCT", confidence: 0.94 };
  if (containsAny(text, STOCK_WORDS)) return { intent: "CHECK_STOCK", confidence: 0.93 };
  if (containsAny(text, PRICE_WORDS)) return { intent: "CHECK_PRICE", confidence: 0.93 };

  const mentionsCategories = containsAny(text, CATEGORY_WORDS);
  const mentionsProducts = containsAny(text, PRODUCT_WORDS);
  const hasListWord = containsAny(text, LIST_WORDS);
  const hasSearchWord = containsAny(text, SEARCH_WORDS);
  const categoryMentioned = catalogNameMentioned(text, categories.map((category) => category.name));
  const productMentioned = catalogNameMentioned(text, products.map((product) => product.name));

  if (mentionsCategories && (hasListWord || hasSearchWord || text === "categorias" || text === "categoria" || text.includes("tipo de producto") || text.includes("tipos de productos"))) {
    return { intent: "LIST_CATEGORIES", confidence: 0.99 };
  }
  if (mentionsProducts && hasListWord) return { intent: "LIST_PRODUCTS", confidence: 0.98 };
  if (categoryMentioned && (hasSearchWord || hasListWord || text.length > 3)) {
    return { intent: "SEARCH_CATEGORY", confidence: 0.91 };
  }
  if (productMentioned || hasSearchWord) return { intent: "SEARCH_PRODUCT", confidence: productMentioned ? 0.9 : 0.72 };
  if (text === "productos" || text === "catalogo" || text === "catalog") return { intent: "LIST_PRODUCTS", confidence: 0.95 };
  return { intent: "UNKNOWN", confidence: 0.2 };
}
