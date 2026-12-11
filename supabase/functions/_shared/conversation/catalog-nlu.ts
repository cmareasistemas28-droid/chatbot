import type {
  Category,
  ConversationContext,
  Intent,
  Product,
} from "../types.ts";
import {
  CATALOG_CACHE_TTL_MS,
  type EcommerceApi,
} from "../api/ecommerce-api.ts";
import { detectIntent } from "../nlu/intent-detector.ts";
import {
  capacities,
  importantTerms,
  nameQueryTerms,
  searchCategories,
  searchProducts,
} from "../nlu/catalog-search.ts";
import { normalizeText } from "../nlu/normalizer.ts";
import { MAIN_MENU_WORDS } from "../nlu/synonyms.ts";

interface CatalogResponse {
  intent: Intent;
  respuestaBot: string;
}
interface CatalogRenderers {
  children: (category: Category, nested?: boolean) => string;
  products: (products: Product[], offset: number) => string;
  detail: (product: Product) => string;
  price: (value: number | string) => string;
  stock: (value: number | string) => string;
}

const catalogFlows = new Set([
  "MAIN_MENU",
  "CATALOG",
  "CATEGORIES",
  "CLASSES",
  "SUBCLASSES",
  "SUBCATEGORIES",
  "PRODUCTS",
  "PRODUCT_DETAIL",
]);
const references = new Set([
  "ese producto",
  "este producto",
  "el producto",
  "ese",
  "este",
  "sus caracteristicas",
  "mas informacion",
]);

/** Traduce referencias de navegación sin confundirlas con opciones de compra o pago. */
export function catalogCommand(
  message: string,
  context: ConversationContext,
): string {
  const text = normalizeText(message);
  if (MAIN_MENU_WORDS.includes(text)) return "menú";
  if (!catalogFlows.has(context.flow ?? "")) return message.trim();
  if (["volver", "regresar", "atras"].includes(text)) {
    return context.flow === "PRODUCTS" && !context.categoryPath?.length
      ? "menú"
      : "0";
  }
  if (
    context.flow === "PRODUCT_DETAIL" &&
    [
      "lista de productos",
      "listado de productos",
      "volver al listado de productos",
    ].includes(text)
  ) return "3";
  if (context.flow === "PRODUCTS") {
    const ordinals = [
      "primero",
      "segundo",
      "tercero",
      "cuarto",
      "quinto",
      "sexto",
      "septimo",
      "octavo",
      "noveno",
      "decimo",
    ];
    const numeric = text.match(
      /^(?:(?:el|la) )?(?:producto|opcion|numero) (\d{1,2})$/,
    );
    if (numeric) return String(context.listingOffset + Number(numeric[1]));
    const ordinal = text.replace(/^(?:el|la|producto|opcion) /, "").replace(
      / (?:producto|opcion)$/,
      "",
    ).replace(/a$/, "o");
    const index = ordinals.indexOf(ordinal);
    if (index >= 0) return String(context.listingOffset + index + 1);
    if (detectIntent(message).intent === "SHOW_MORE") return "M";
  }
  return message.trim();
}

/** NLU del catálogo independiente de WhatsApp. Reutiliza API, contexto y renderizadores existentes. */
export class CatalogNlu {
  constructor(
    private readonly api: EcommerceApi,
    private readonly render: CatalogRenderers,
  ) {}

  async respond(
    message: string,
    context: ConversationContext,
  ): Promise<CatalogResponse | null> {
    if (context.flow && !catalogFlows.has(context.flow)) return null;
    const detection = detectIntent(message);
    if (
      context.catalogSearch &&
      ((context.flow === "PRODUCTS" && message.toUpperCase() === "M") ||
        detection.intent === "SHOW_MORE")
    ) {
      const response = await this.refreshSearch(context);
      if (response) return response;
    }
    if (/^[MNPC]$/i.test(message)) return null;
    if (/^\d+$/.test(message)) {
      const number = Number(message);
      const choices = context.categoryPath?.length
        ? context.categoryPath.at(-1)?.subcategories ?? []
        : context.lastCategories ?? [];
      if (
        number === 0 ||
        (!context.flow || context.flow === "MAIN_MENU") && number <= 9 ||
        ["CATEGORIES", "CLASSES", "SUBCLASSES", "SUBCATEGORIES", "PRODUCTS", "PRODUCT_DETAIL"].includes(context.flow ?? "") && message.length <= 2 ||
        context.flow === "PRODUCTS" && number <= context.lastProducts.length ||
        context.flow === "PRODUCT_DETAIL" && number <= 5 ||
        ["CATEGORIES", "CLASSES", "SUBCLASSES", "SUBCATEGORIES"].includes(
            context.flow ?? "",
          ) && number <= choices.length
      ) return null;
    }
    const text = normalizeText(message);
    if (
      detection.intent === "LIST_CATEGORIES" || detection.intent === "GREETING"
    ) return null;
    if (
      detection.intent === "LIST_CLASSES" ||
      detection.intent === "LIST_SUBCLASSES"
    ) {
      return this.hierarchy(
        message,
        context,
        detection.intent === "LIST_SUBCLASSES",
      );
    }
    const path = context.categoryPath ?? [];
    const terms = nameQueryTerms(message);
    const scopeMatch = text.match(
      /\b(?:esta|este|esa|ese) (categoria|clase|subclase)\b/,
    );
    const scopeRequested = Boolean(scopeMatch);
    const scopeDepth = scopeMatch?.[1] === "categoria"
      ? 1
      : scopeMatch?.[1] === "clase"
      ? 2
      : 3;
    const scopeNode = scopeRequested ? path[scopeDepth - 1] : undefined;
    if (scopeRequested && !scopeNode && !terms.length) {
      return {
        intent: "UNKNOWN",
        respuestaBot:
          "Primero selecciona la categoría, clase o subclase que deseas consultar.",
      };
    }
    if (
      detection.intent === "LIST_PRODUCTS" &&
      catalogFlows.has(context.flow ?? "") && context.flow !== "MAIN_MENU" &&
      !scopeRequested
    ) return null;

    // Una categoría/clase nombrada se puede elegir sin memorizar su número.
    if (
      ["CATEGORIES", "CLASSES", "SUBCLASSES", "SUBCATEGORIES"].includes(
        context.flow ?? "",
      ) &&
      (detection.intent === "UNKNOWN" ||
        /\b(?:ver|muestrame|mostrar)\b/.test(text) ||
        (path.length
          ? path.at(-1)?.subcategories ?? []
          : context.lastCategories ?? []).some((category) =>
            normalizeText(category.name) === text
          ))
    ) {
      const choices = path.length
        ? path.at(-1)?.subcategories ?? []
        : context.lastCategories ?? [];
      const matches = searchCategories(message, choices, 1);
      if (matches.length === 1) {
        return this.selectCategory(context, [...path, matches[0].category]);
      }
      if (matches.length > 1) {
        return {
          intent: "UNKNOWN",
          respuestaBot:
            "Hay varias opciones parecidas. Indica el nombre completo o el número del listado.",
        };
      }
    }

    if (references.has(text)) {
      return context.selectedProduct
        ? this.showDetail(context, context.selectedProduct)
        : {
          intent: "UNKNOWN",
          respuestaBot:
            "¿Qué producto deseas ver? Elige su número del listado o escribe su nombre.",
        };
    }
    if (detection.intent === "SHOW_MORE") {
      if (!context.lastProducts.length) {
        return {
          intent: "UNKNOWN",
          respuestaBot:
            "Primero dime qué producto buscas o escribe «ver categorías».",
        };
      }
      context.flow = "PRODUCTS";
      context.selectedProduct = undefined;
      return {
        intent: "LIST_PRODUCTS",
        respuestaBot: this.render.products(
          context.lastProducts,
          context.listingOffset,
        ),
      };
    }
    if (
      (detection.intent === "CHECK_PRICE" ||
        detection.intent === "CHECK_STOCK") && !terms.length
    ) {
      if (!context.selectedProduct) {
        return {
          intent: detection.intent,
          respuestaBot:
            "¿De qué producto deseas consultar ese dato? Elige un número del listado o escribe su nombre.",
        };
      }
      return this.quote(context, context.selectedProduct, detection.intent);
    }
    if (
      ["UNKNOWN", "SEARCH_PRODUCT"].includes(detection.intent) &&
      !terms.length
    ) {
      return {
        intent: "UNKNOWN",
        respuestaBot:
          "¿Qué producto buscas? Escribe una palabra o una parte del nombre del producto.",
      };
    }

    let query = terms.join(" ");
    const capacityOnly = terms.length > 0 &&
      terms.every((term) => capacities(term).length > 0);
    const previousQuery = context.catalogSearch?.query ??
      context.selectedProduct?.name;
    if (capacityOnly && previousQuery) {
      query = [
        ...nameQueryTerms(previousQuery).filter((term) =>
          !capacities(term).length
        ),
        ...terms,
      ].join(" ");
    }
    const scope = scopeRequested && !terms.length ? scopeNode?.id : undefined;
    const extreme = detection.intent === "CHEAPEST_PRODUCT" ||
      detection.intent === "MOST_EXPENSIVE_PRODUCT";
    if (extreme && !query) query = context.catalogSearch?.query ?? "";
    if (extreme && !query) {
      return {
        intent: "UNKNOWN",
        respuestaBot:
          "Escribe una palabra o parte del nombre del producto que buscas.",
      };
    }
    const products = scope !== undefined
      ? await this.api.getProductsByCategory(scope)
      : await this.api.getProducts();
    const search = query
      ? searchProducts(
        capacityOnly || extreme && !terms.length ? query : message,
        products,
      )
      : undefined;
    if (search) query = search.entities.terms.join(" ");
    const results = search
      ? search.matches.map((match) => match.product)
      : products;

    if (!results.length) {
      context.selectedProduct = undefined;
      // Solo términos normalizados, no el mensaje completo (puede traer DNI o teléfonos).
      console.info(JSON.stringify({
        evento: "busqueda_sin_resultado",
        terminos: search?.entities.terms ?? [],
        categoria: scope ?? null,
      }));
      return {
        intent: "SEARCH_PRODUCT",
        respuestaBot:
          "No encontré productos con un nombre suficientemente parecido. Escribe otra palabra o una parte del nombre del producto, o escribe «ver categorías» para regresar al catálogo.",
      };
    }
    context.catalogSearch = {
      query,
      categoryId: scope,
      updatedAt: new Date().toISOString(),
    };
    if (scope === undefined) {
      context.categoryPath = [];
      context.currentCategoryId = undefined;
      context.currentCategoryName = undefined;
    }
    if (
      (detection.intent === "CHECK_PRICE" ||
        detection.intent === "CHECK_STOCK") && results.length === 1
    ) return this.quote(context, results[0], detection.intent);
    const specific = search?.matches.length === 1 && search.matches[0].specific;
    if (specific && !extreme) {
      context.lastProducts = results;
      context.listingOffset = 0;
      return this.showDetail(context, results[0]);
    }
    context.lastProducts = results;
    context.listingOffset = 0;
    context.selectedProduct = undefined;
    context.flow = "PRODUCTS";
    context.lastIntent = "LIST_PRODUCTS";
    const intro =
      detection.intent === "CHECK_PRICE" || detection.intent === "CHECK_STOCK"
        ? "Hay varios productos que coinciden. Elige uno para consultar el dato actualizado."
        : "🔎 Coincidencias del catálogo. El precio y el stock se confirman al abrir el producto.";
    return {
      intent: "LIST_PRODUCTS",
      respuestaBot: `${intro}\n\n${this.render.products(results, 0)}`,
    };
  }

  private number(value: unknown): number | undefined {
    if (
      !(typeof value === "number" || typeof value === "string") ||
      String(value).trim() === ""
    ) return undefined;
    const amount = Number(value);
    return Number.isFinite(amount) ? amount : undefined;
  }

  private async refreshSearch(
    context: ConversationContext,
  ): Promise<CatalogResponse | null> {
    const search = context.catalogSearch!;
    const age = Date.now() - Date.parse(search.updatedAt);
    if (Number.isFinite(age) && age >= 0 && age < CATALOG_CACHE_TTL_MS) {
      return null;
    }
    const categoryId = search.query ? undefined : search.categoryId;
    const catalog = categoryId === undefined
      ? await this.api.getProducts()
      : await this.api.getProductsByCategory(categoryId);
    context.lastProducts = search.query
      ? searchProducts(search.query, catalog).matches.map((match) =>
        match.product
      )
      : catalog;
    context.catalogSearch = {
      ...search,
      categoryId,
      updatedAt: new Date().toISOString(),
    };
    context.selectedProduct = undefined;
    if (!context.lastProducts.length) {
      context.listingOffset = 0;
      if ((context.categoryPath?.length ?? 0) >= 3) {
        const parent = await this.selectCategory(
          context,
          context.categoryPath!.slice(0, -1),
        );
        return {
          ...parent,
          respuestaBot:
            `No hay productos disponibles para esa búsqueda. Escoge otra subclase.\n\n${parent.respuestaBot}`,
        };
      }
      return {
        intent: "LIST_PRODUCTS",
        respuestaBot: this.render.products([], 0),
      };
    }
    if (context.listingOffset >= context.lastProducts.length) {
      context.listingOffset = 0;
      context.flow = "PRODUCTS";
      return {
        intent: "LIST_PRODUCTS",
        respuestaBot: this.render.products(context.lastProducts, 0),
      };
    }
    return null;
  }

  private async showDetail(
    context: ConversationContext,
    selected: Product,
  ): Promise<CatalogResponse> {
    const product = await this.api.getProduct(selected.id);
    if (product.active === false) {
      context.selectedProduct = undefined;
      return {
        intent: "SEARCH_PRODUCT",
        respuestaBot:
          "Este producto ya no está disponible. Prueba otra búsqueda o escribe «ver categorías».",
      };
    }
    context.selectedProduct = product;
    if (
      !context.lastProducts.some((item) =>
        String(item.id) === String(product.id)
      )
    ) {
      context.lastProducts = [product];
      context.listingOffset = 0;
    }
    context.flow = "PRODUCT_DETAIL";
    context.lastIntent = "PRODUCT_DETAIL";
    return {
      intent: "PRODUCT_DETAIL",
      respuestaBot: this.render.detail(product),
    };
  }

  private async quote(
    context: ConversationContext,
    selected: Product,
    intent: "CHECK_PRICE" | "CHECK_STOCK",
  ): Promise<CatalogResponse> {
    const product = await this.api.getProduct(selected.id);
    if (product.active === false) {
      context.selectedProduct = undefined;
      return {
        intent,
        respuestaBot:
          "Este producto ya no está disponible. Puedes buscar otro producto.",
      };
    }
    context.selectedProduct = product;
    return {
      intent,
      respuestaBot: intent === "CHECK_PRICE"
        ? `💰 ${product.name}: ${this.render.price(product.price)}.`
        : `📦 ${product.name}: ${this.render.stock(product.stock)}.`,
    };
  }

  private async hierarchy(
    message: string,
    context: ConversationContext,
    nested: boolean,
  ): Promise<CatalogResponse> {
    const path = context.categoryPath ?? [];
    let selected = nested ? path.slice(0, 2) : path.slice(0, 1);
    const terms = importantTerms(message);
    if (terms.length) {
      const categories = context.lastCategories?.length
        ? context.lastCategories
        : await this.api.getCategories();
      let matches = searchCategories(message, categories, nested ? 2 : 1);
      if (nested && path.length && matches.length > 1) {
        const scoped = matches.filter((match) =>
          String(match.path[0].id) === String(path[0].id)
        );
        if (scoped.length) matches = scoped;
      }
      if (matches.length !== 1) {
        return {
          intent: "UNKNOWN",
          respuestaBot: matches.length > 1
            ? "Hay varias categorías o clases con nombres parecidos. Indica el nombre completo o el número del listado."
            : "No identifiqué esa categoría o clase. Escribe su nombre o selecciona un número del listado.",
        };
      }
      context.lastCategories = categories;
      selected = matches[0].path;
    }
    if (!selected.length) {
      return {
        intent: nested ? "LIST_SUBCLASSES" : "LIST_CLASSES",
        respuestaBot:
          "Primero selecciona una categoría. Puedes escribir «ver categorías».",
      };
    }
    return this.selectCategory(context, selected);
  }

  private async selectCategory(
    context: ConversationContext,
    path: Category[],
  ): Promise<CatalogResponse> {
    let category = path.at(-1)!;
    let notice = "";
    if (!category.subcategories && category.isLeaf === false) {
      category = await this.api.getCategory(category.id);
      path = [...path.slice(0, -1), category];
    }
    context.categoryPath = path;
    context.currentCategoryId = String(category.id);
    context.currentCategoryName = category.name;
    context.selectedProduct = undefined;
    context.listingOffset = 0;
    context.lastProducts = [];
    if (path.length >= 3 && !category.subcategories?.length) {
      const products = await this.api.getProductsByCategory(category.id);
      if (products.length) {
        context.lastProducts = products;
        context.flow = "PRODUCTS";
        context.catalogSearch = {
          query: category.name,
          categoryId: category.id,
          updatedAt: new Date().toISOString(),
        };
        return {
          intent: "LIST_PRODUCTS",
          respuestaBot: this.render.products(products, 0),
        };
      }
      notice =
        `No hay productos disponibles en ${category.name}. Escoge otra subclase.\n\n`;
      context.categoryPath = path.slice(0, -1);
      context.currentCategoryId = String(path.at(-2)!.id);
      context.currentCategoryName = path.at(-2)!.name;
      category = path.at(-2)!;
    }
    context.flow = context.categoryPath.length > 1 ? "SUBCLASSES" : "CLASSES";
    context.lastIntent = "LIST_SUBCATEGORIES";
    return {
      intent: "LIST_SUBCATEGORIES",
      respuestaBot: notice +
        this.render.children(category, context.categoryPath.length > 1),
    };
  }
}
