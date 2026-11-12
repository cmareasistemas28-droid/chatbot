import { EcommerceApi } from "../api/ecommerce-api.ts";
import { detectIntent } from "../nlu/intent-detector.ts";
import { normalizeText } from "../nlu/normalizer.ts";
import type { Category, Product } from "../types.ts";
import { createContextStore, newContext, type ContextStore } from "./context-store.ts";

const PAGE_SIZE = 5;

function price(value: number | string): string {
  const amount = Number(value);
  return Number.isFinite(amount) ? `S/ ${amount.toFixed(2)}` : "Precio no disponible";
}

function stock(value: number | string): string {
  const amount = Number(value);
  return Number.isFinite(amount) ? `${amount} unidades` : "stock no disponible";
}

function productLine(product: Product, index?: number): string {
  const prefix = index === undefined ? "" : `${index}. `;
  const brand = product.brand ? ` | Marca: ${product.brand}` : "";
  return `${prefix}${product.name} — ${price(product.price)}\n   Stock: ${stock(product.stock)}${brand}`;
}

function sameText(a: string | number | undefined, b: string | number | undefined): boolean {
  return a !== undefined && b !== undefined && normalizeText(String(a)) === normalizeText(String(b));
}

function findCategory(message: string, categories: Category[]): Category | undefined {
  const text = normalizeText(message);
  const exact = categories.find((category) => {
    return text.includes(normalizeText(category.name)) || (category.slug && text.includes(normalizeText(category.slug)));
  });
  if (exact) return exact;

  const messageTokens = new Set(text.split(" ").filter((token) => token.length >= 4));
  let best: { category: Category; score: number } | undefined;
  for (const category of categories) {
    const overlap = normalizeText(category.name)
      .split(" ")
      .filter((token) => token.length >= 4 && messageTokens.has(token)).length;
    if (overlap > (best?.score ?? 0)) best = { category, score: overlap };
  }
  return best && best.score > 0 ? best.category : undefined;
}

function findProducts(message: string, products: Product[]): Product[] {
  const text = normalizeText(message);
  const ignored = new Set(["quiero", "busco", "tienes", "dame", "muestra", "mostrar", "ver", "un", "una", "el", "la", "de"]);
  const queryTokens = new Set(text.split(" ").filter((token) => token.length >= 3 && !ignored.has(token)));

  return products
    .map((product) => {
      const searchable = normalizeText(`${product.name} ${product.brand ?? ""} ${product.description ?? ""}`);
      const exact = searchable.includes(text) || text.includes(normalizeText(product.name));
      const overlap = [...queryTokens].filter((token) => searchable.includes(token)).length;
      return { product, score: exact ? 100 + overlap : overlap };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((item) => item.product);
}

function filterByCategory(products: Product[], category: Category): Product[] {
  return products.filter((product) => sameText(product.categoryId, category.id) || sameText(product.categoryName, category.name));
}

function menu(): string {
  return "¡Hola! 👋 Bienvenido a nuestra tienda.\n\n¿En qué puedo ayudarte?\n\n1. Ver categorías\n2. Ver productos\n3. Buscar un producto\n4. Consultar precios y stock";
}

function listProducts(products: Product[], offset: number): string {
  const page = products.slice(offset, offset + PAGE_SIZE);
  if (!page.length) return "No hay más productos para mostrar.";
  const lines = page.map((product, index) => productLine(product, offset + index + 1));
  const hasMore = offset + PAGE_SIZE < products.length;
  return `🛒 Estos son nuestros productos disponibles:\n\n${lines.join("\n\n")}\n\n${hasMore ? "Escribe \"ver más\" para continuar." : "No hay más productos en el catálogo."}`;
}

export class ChatbotService {
  constructor(
    private readonly api = new EcommerceApi(),
    private readonly contextStore: ContextStore = createContextStore(),
  ) {}

  async respond(conversationId: string, message: string): Promise<{ intent: string; respuestaBot: string }> {
    const previous = await this.contextStore.get(conversationId);
    const context = previous ?? newContext(conversationId);
    const trimmedMessage = message.trim();
    if (!trimmedMessage) return { intent: "UNKNOWN", respuestaBot: "Escribe una consulta para poder ayudarte." };

    try {
      const quickDetection = detectIntent(trimmedMessage);
      if (quickDetection.intent === "GREETING") {
        context.lastIntent = quickDetection.intent;
        context.updatedAt = new Date().toISOString();
        await this.contextStore.save(context);
        return { intent: quickDetection.intent, respuestaBot: menu() };
      }

      const preliminary = detectIntent(trimmedMessage);
      let catalog: { categories: Category[]; products: Product[] };

      if (preliminary.intent === "LIST_CATEGORIES") {
        catalog = { categories: await this.api.getCategories(), products: [] };
      } else if (preliminary.intent === "LIST_PRODUCTS" || preliminary.intent === "CHECK_PRICE" || preliminary.intent === "CHECK_STOCK" || preliminary.intent === "CHEAPEST_PRODUCT" || preliminary.intent === "MOST_EXPENSIVE_PRODUCT") {
        catalog = { categories: [], products: await this.api.getProducts() };
      } else if (preliminary.intent === "SHOW_MORE") {
        catalog = { categories: [], products: [] };
      } else {
        catalog = await this.api.getCatalog();
      }
      const detection = detectIntent(trimmedMessage, catalog.categories, catalog.products);
      let response: string;

      switch (detection.intent) {
        case "GREETING":
          response = menu();
          break;
        case "LIST_CATEGORIES": {
          response = catalog.categories.length
            ? `📂 Estas son nuestras categorías disponibles:\n\n${catalog.categories.map((category, index) => `${index + 1}. ${category.name}`).join("\n")}\n\n¿Qué categoría deseas consultar?`
            : "En este momento no hay categorías disponibles.";
          context.currentCategoryId = undefined;
          context.currentCategoryName = undefined;
          context.lastProducts = [];
          context.listingOffset = 0;
          break;
        }
        case "LIST_PRODUCTS":
          context.lastProducts = catalog.products;
          context.listingOffset = 0;
          response = listProducts(context.lastProducts, 0);
          break;
        case "SEARCH_CATEGORY": {
          const category = findCategory(trimmedMessage, catalog.categories);
          if (!category) {
            response = "No pude identificar la categoría. Escríbeme, por ejemplo: ‘muéstrame audífonos’.";
            break;
          }
          const products = filterByCategory(catalog.products, category);
          context.currentCategoryId = String(category.id);
          context.currentCategoryName = category.name;
          context.lastProducts = products;
          context.listingOffset = 0;
          response = products.length
            ? `📂 Productos de ${category.name}:\n\n${listProducts(products, 0)}`
            : `No encontré productos disponibles en la categoría ${category.name}.`;
          break;
        }
        case "SEARCH_PRODUCT": {
          const results = findProducts(trimmedMessage, catalog.products);
          if (!results.length) {
            response = "No encontré ese producto. Puedes probar con otro nombre o escribir ‘ver productos’.";
            break;
          }
          context.lastProducts = results;
          context.selectedProduct = results[0];
          context.listingOffset = 0;
          response = `🔎 Encontré estos productos:\n\n${results.map((product, index) => productLine(product, index + 1)).join("\n\n")}\n\n¿Quieres consultar el precio o el stock de alguno?`;
          break;
        }
        case "CHECK_PRICE":
        case "CHECK_STOCK": {
          const results = findProducts(trimmedMessage, catalog.products);
          const product = results[0] ?? context.selectedProduct ?? context.lastProducts[0];
          if (!product) {
            response = "¿De qué producto deseas consultar el precio o el stock?";
            break;
          }
          context.selectedProduct = product;
          response = detection.intent === "CHECK_PRICE"
            ? `💰 ${product.name} cuesta ${price(product.price)}.`
            : `📦 ${product.name} tiene ${stock(product.stock)}.`;
          break;
        }
        case "CHEAPEST_PRODUCT":
        case "MOST_EXPENSIVE_PRODUCT": {
          const candidates = context.lastProducts.length ? context.lastProducts : catalog.products;
          if (!candidates.length) {
            response = "Primero dime qué categoría o productos deseas consultar.";
            break;
          }
          const sorted = [...candidates].sort((a, b) => Number(a.price) - Number(b.price));
          const product = detection.intent === "CHEAPEST_PRODUCT" ? sorted[0] : sorted[sorted.length - 1];
          context.selectedProduct = product;
          response = detection.intent === "CHEAPEST_PRODUCT"
            ? `💸 El producto más barato es:\n\n${productLine(product)}`
            : `💎 El producto de mayor precio es:\n\n${productLine(product)}`;
          break;
        }
        case "SHOW_MORE": {
          if (!context.lastProducts.length) {
            response = "Primero escribe ‘ver productos’ para mostrar el catálogo.";
            break;
          }
          context.listingOffset += PAGE_SIZE;
          response = listProducts(context.lastProducts, context.listingOffset);
          if (context.listingOffset >= context.lastProducts.length) context.listingOffset = 0;
          break;
        }
        default:
          response = "No estoy seguro de haber entendido. Puedes escribir ‘ver categorías’, ‘ver productos’ o ‘buscar audífonos’.";
      }

      context.lastIntent = detection.intent;
      context.updatedAt = new Date().toISOString();
      await this.contextStore.save(context);
      return { intent: detection.intent, respuestaBot: response };
    } catch (error) {
      console.error("Error procesando mensaje del chatbot:", error);
      return { intent: "ERROR", respuestaBot: "No pude consultar el catálogo en este momento. Inténtalo nuevamente en unos segundos." };
    }
  }
}
