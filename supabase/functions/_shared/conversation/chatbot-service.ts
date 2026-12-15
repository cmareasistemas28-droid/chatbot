import { EcommerceApi } from "../api/ecommerce-api.ts";
import { detectIntent, isExplicitProductSearch } from "../nlu/intent-detector.ts";
import { normalizeText } from "../nlu/normalizer.ts";
import type { Category, Product } from "../types.ts";
import { createContextStore, newContext, type ContextStore } from "./context-store.ts";
import { deliveryAddressPrompt, handlePaymentFlow, type IncomingImage, PAYMENT_ACCOUNTS, paymentMethodsInfo, PAYMENT_VERIFICATION_NOTICE } from "./payment-flow.ts";
import { createOrderSource, type OrderSource } from "../api/orders-api.ts";
import { handleOrderFlow, orderLookupPrompt } from "./order-flow.ts";
import { CatalogNlu, catalogCommand } from "./catalog-nlu.ts";
import { nameQueryTerms } from "../nlu/catalog-search.ts";

const PAGE_SIZE = 4;

function deliveryMenu(): string {
  return "¡Perfecto! 🙌 Ahora elige cómo deseas recibir tu pedido.\n\n🚚 ¿Qué método de entrega prefieres?\n\n1. 🏬 Recojo en tienda\n2. 🛵 Delivery";
}

function pickupPaymentInstructions(product?: Product): string {
  return `🛍️ *Producto:* ${product?.name ?? "Por confirmar"}\n💰 *Total a pagar (incluye IGV):* 👉 *${product ? price(product.price) : "Por confirmar"}* 👈\n\n\n💳 *PAGUE POR ESTOS MEDIOS:*\n\n📱 *Yape y Plin:* ${PAYMENT_ACCOUNTS.yapePlin}\n\n👤 *Titular banco:* ${PAYMENT_ACCOUNTS.holder}\n\n🏦 *BCP:* ${PAYMENT_ACCOUNTS.bcp}\n🏦 *Interbank:* ${PAYMENT_ACCOUNTS.interbank}\n\n📸 Una vez realizado el pago, envía la captura.\n🪪 Escribe tu *DNI o RUC* para continuar.\n\n${PAYMENT_VERIFICATION_NOTICE}\n\nN. Ir al menú principal`;
}

function price(value: number | string): string {
  if ((typeof value !== "number" && typeof value !== "string") || String(value).trim() === "") return "Precio no disponible";
  const amount = Number(value);
  return Number.isFinite(amount) ? `S/ ${amount.toFixed(2)}` : "Precio no disponible";
}

function stock(value: number | string): string {
  if ((typeof value !== "number" && typeof value !== "string") || String(value).trim() === "") return "stock no disponible";
  const amount = Number(value);
  return Number.isFinite(amount) ? `${amount} unidades` : "stock no disponible";
}

function productLine(product: Product, index?: number): string {
  const prefix = index === undefined ? "" : `${index}. `;
  const lines = [`${prefix}${product.name}`, `💰 Precio: ${price(product.price)}`, `📦 Stock: ${stock(product.stock)}`];
  if (product.brand) lines.push(`🏷️ Marca: ${product.brand}`);
  return lines.join("\n");
}

function productDetails(product: Product): string {
  const lines = [`🛍️ *${product.name}*`, "", `💰 *Precio:* ${price(product.price)}`, `📦 *Stock:* ${stock(product.stock)}`];
  if (product.brand || product.categoryName || product.warrantyMonths !== undefined) lines.push("", "📋 *Información del producto:*");
  if (product.brand) lines.push(`🏷️ *Marca:* ${product.brand}`);
  if (product.categoryName) lines.push(`🗂️ *Subcategoría:* ${product.categoryName}`);
  if (product.warrantyMonths !== undefined) lines.push(`🛡️ *Garantía:* ${product.warrantyMonths} meses`);
  const description = product.description?.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  lines.push(description ? `\n📝 *Descripción:*\n${description.slice(0, 2200)}` : "\n📝 Descripción no disponible.");
  if (product.imageUrl && /^https?:\/\//i.test(product.imageUrl)) lines.push(`\n🖼️ *Foto del producto:*\n${product.imageUrl}`);
  return `${lines.join("\n")}\n\n¿Qué deseas hacer?\n\n1. Comprar ahora\n2. Comprar mediante un asesor atención 8 am a 9 pm\n3. Volver al listado de productos\n4. Volver a subclases\n5. Comprar desde la página web`;
}

function menu(): string {
  return "*¡Hola! 👋🤖 Bienvenido a la tienda (Ciber-Max) 🛒💻*\n\n¡Qué gusto saludarte! 💚 Soy tu asistente virtual y estoy aquí para ayudarte a encontrar lo que necesitas, consultar tu pedido o hablar con un asesor. 🤝\n\n¿En qué puedo ayudarte hoy? 😊\n\n1. Explorar productos y comprar.\n2. Consultar pedido o problema.\n3. Hablar con un asesor.\n\n👉 *Elige un número.*";
}

function listCategories(categories: Category[]): string {
  return categories.length
    ? `📂 Estas son nuestras categorías disponibles:\n\n${categories.map((category, index) => `${index + 1}. ${category.name}`).join("\n")}\n\n0. Regresar al menú\n\n👉 Elige un número.`
    : "En este momento no hay categorías disponibles.";
}

function listSubcategories(category: Category, nested = false): string {
  const children = category.subcategories ?? [];
  const list = children.length
    ? children.map((child, index) => `${index + 1}. ${child.name}`).join("\n")
    : `En este momento no hay ${nested ? "subclases" : "clases"} disponibles.`;
  return `💻 ${nested ? "Subclases" : "Clases"} de ${category.name}:\n\n${list}\n\n0. Regresar a ${nested ? "clases" : "categorías"}\n\n👉 Elige ${nested ? "una subclase" : "una clase"}.\n\nN. Regresar al menú`;
}

function productNavigation(): string {
  return "M. Ver más productos\n\nN. Ir al menú principal\n\n0. Volver a subclases";
}

function listProducts(products: Product[], offset: number): string {
  const page = products.slice(offset, offset + PAGE_SIZE);
  if (!page.length) return `No hay más productos para mostrar.\n\n${productNavigation()}`;
  const lines = page.map((product, index) => productLine(product, offset + index + 1));
  return `🛒 Estos son nuestros productos disponibles:\n\n${lines.join("\n\n")}\n\n¿Te interesa alguno? Escribe el número del producto para ver sus características y comprarlo.\n\n${productNavigation()}`;
}

export class ChatbotService {
  private readonly catalogNlu: CatalogNlu;
  constructor(
    private readonly api = new EcommerceApi(),
    private readonly contextStore: ContextStore = createContextStore(),
    private readonly orderSource: OrderSource = createOrderSource(),
  ) {
    this.catalogNlu = new CatalogNlu(api, { children: listSubcategories,
      products: listProducts, detail: productDetails, price, stock });
  }

  async respond(conversationId: string, message: string, image?: IncomingImage): Promise<{ intent: string; respuestaBot: string }> {
    const result = await this.respondToMessage(conversationId, message, image);
    if (result.intent === "GREETING") return result;
    const hasMenuOption = /(?:^|\n)(?:0|4|N)\. (?:(?:Volver|Ir) al menú principal|Regresar al menú)(?:\n|$)/.test(result.respuestaBot);
    return { ...result, respuestaBot: hasMenuOption ? result.respuestaBot
      : `${result.respuestaBot}\n\nN. Volver al menú principal` };
  }

  private async respondToMessage(conversationId: string, message: string, image?: IncomingImage): Promise<{ intent: string; respuestaBot: string }> {
    const previous = await this.contextStore.get(conversationId);
    const context = previous ?? newContext(conversationId);
    const trimmedMessage = catalogCommand(message.trim(), context);
    if (!trimmedMessage && !image) return { intent: "UNKNOWN", respuestaBot: "Escribe una consulta para poder ayudarte." };

    try {
      // El mensaje de la app llega con "Precio:", que el detector tomaría como CHECK_PRICE.
      const reference = /Ref:\s*P-(\d+)/i.exec(message);
      if (reference) {
        const product = await this.api.getProduct(reference[1]);
        if (product.active === false) {
          return { intent: "SEARCH_PRODUCT", respuestaBot: "Este producto ya no está disponible. Prueba otra búsqueda o escribe «ver categorías»." };
        }
        context.selectedProduct = product;
        context.lastProducts = [product];
        context.listingOffset = 0;
        context.flow = "PRODUCT_DETAIL";
        context.lastIntent = "PRODUCT_DETAIL";
        context.updatedAt = new Date().toISOString();
        await this.contextStore.save(context);
        return { intent: "PRODUCT_DETAIL", respuestaBot: productDetails(product) };
      }
      const quickDetection = detectIntent(trimmedMessage);
      if (quickDetection.intent === "GREETING" || ["menu", "n"].includes(normalizeText(trimmedMessage))) {
        context.flow = "MAIN_MENU";
        context.categoryPath = [];
        context.currentCategoryId = undefined;
        context.currentCategoryName = undefined;
        context.selectedProduct = undefined;
        context.lastProducts = [];
        context.listingOffset = 0;
        context.deliveryMethod = undefined;
        context.delivery = undefined;
        context.catalogSearch = undefined;
        context.lastIntent = "GREETING";
        context.updatedAt = new Date().toISOString();
        await this.contextStore.save(context);
        return { intent: "GREETING", respuestaBot: menu() };
      }

      if (quickDetection.intent === "PAYMENT_METHODS" && !image) {
        context.flow ??= "MAIN_MENU";
        context.lastIntent = "PAYMENT_METHODS";
        context.updatedAt = new Date().toISOString();
        await this.contextStore.save(context);
        return { intent: "PAYMENT_METHODS", respuestaBot: paymentMethodsInfo() };
      }

      const atMenu = context.flow === "MAIN_MENU" || (!context.flow && context.lastIntent === "GREETING") || !previous;
      if (context.flow === "RECEIPT_COMPLETE" && !image &&
        ["1", "rastreo de este pedido", "rastrear pedido"].includes(normalizeText(trimmedMessage))) {
        const tracking = handlePaymentFlow(context, "1")!;
        context.updatedAt = new Date().toISOString();
        await this.contextStore.save(context);
        return tracking;
      }
      // El código de pedido es una consulta explícita, incluso fuera del menú de pedidos.
      if (/^PED-\d{6}$/i.test(trimmedMessage)) {
        context.flow = "ORDER_SUPPORT";
        context.lastIntent = "ORDER_SUPPORT";
        context.orderContext = undefined;
      }
      // Una búsqueda explícita cambia del visor de pedidos o del cierre de compra al catálogo.
      // Los reportes, la asesoría y los datos de pago conservan su captura actual.
      const newNameQuery = ["RECEIPT_COMPLETE", "PURCHASE_TRACKING"].includes(context.flow ?? "") && !image &&
        !/^(?:\d|[MNPC])$/i.test(trimmedMessage) &&
        ["UNKNOWN", "SEARCH_PRODUCT"].includes(quickDetection.intent) && nameQueryTerms(trimmedMessage).length > 0;
      if (["ORDER_SUPPORT", "ORDER_DETAIL", "ORDER_LIST", "RECEIPT_COMPLETE", "PURCHASE_TRACKING"].includes(context.flow ?? "") &&
        (isExplicitProductSearch(trimmedMessage) || newNameQuery)) {
        context.flow = "MAIN_MENU";
        context.catalogSearch = undefined;
      }
      const orderResponse = await handleOrderFlow(context, trimmedMessage, this.orderSource);
      if (orderResponse?.mainMenu) return this.respondToMessage(conversationId, "menú");
      if (orderResponse) {
        context.updatedAt = new Date().toISOString();
        await this.contextStore.save(context);
        return orderResponse;
      }
      if (["RECEIPT_COMPLETE", "PURCHASE_TRACKING", "DELIVERY_ADDRESS", "DELIVERY_PAYMENT", "RECEIPT_TYPE", "INVOICE_DETAILS"].includes(context.flow ?? "") && normalizeText(trimmedMessage) === "p") {
        context.flow = "PRODUCTS";
        context.lastIntent = "LIST_PRODUCTS";
        context.selectedProduct = undefined;
        context.updatedAt = new Date().toISOString();
        await this.contextStore.save(context);
        return { intent: "LIST_PRODUCTS", respuestaBot: listProducts(context.lastProducts, context.listingOffset) };
      }
      const paymentResponse = handlePaymentFlow(context, trimmedMessage, image);
      if (paymentResponse) {
        context.updatedAt = new Date().toISOString();
        await this.contextStore.save(context);
        return paymentResponse;
      }
      if (image) return { intent: "UNKNOWN", respuestaBot: "Para enviar una captura de pago, primero elige un producto y un método de entrega." };
      if (context.flow === "DELIVERY_METHOD") {
        if (trimmedMessage === "2") {
          context.flow = "DELIVERY_ADDRESS";
          context.lastIntent = "DELIVERY_ADDRESS";
          context.deliveryMethod = "delivery";
          context.delivery = undefined;
          context.payment = undefined;
          context.updatedAt = new Date().toISOString();
          await this.contextStore.save(context);
          return { intent: "DELIVERY_ADDRESS", respuestaBot: deliveryAddressPrompt() };
        }
        if (trimmedMessage === "1") {
          context.flow = "PICKUP_PAYMENT";
          context.lastIntent = "PICKUP_PAYMENT";
          context.deliveryMethod = "pickup";
          context.payment = { status: "pending_verification" };
          context.updatedAt = new Date().toISOString();
          await this.contextStore.save(context);
          return { intent: "PICKUP_PAYMENT", respuestaBot: pickupPaymentInstructions(context.selectedProduct) };
        }
        return { intent: "DELIVERY_METHOD", respuestaBot: deliveryMenu() };
      }
      if (atMenu && (trimmedMessage === "2" || trimmedMessage === "3")) {
        const order = trimmedMessage === "2";
        const intent = order ? "ORDER_SUPPORT" : "CONTACT_ADVISOR";
        context.flow = intent;
        context.lastIntent = intent;
        context.supportRequest = { kind: order ? "order" : "advisor", status: "awaiting_details" };
        if (order) context.orderContext = undefined;
        context.updatedAt = new Date().toISOString();
        await this.contextStore.save(context);
        return { intent, respuestaBot: order
          ? `${this.orderSource.example ? "🧪 DEMOSTRACIÓN: datos de ejemplo, no corresponden a pedidos reales.\n\n" : ""}${orderLookupPrompt}`
          : "👤 Cuéntame el motivo por el que deseas contactar con un asesor.\n\nPuedes escribir ‘menú’ para volver al inicio." };
      }
      if (context.flow === "CONTACT_ADVISOR") {
        context.supportRequest = { kind: "advisor", details: trimmedMessage, status: "recorded" };
        context.lastIntent = context.flow;
        context.updatedAt = new Date().toISOString();
        await this.contextStore.save(context);
        return { intent: context.flow, respuestaBot: "Gracias. El motivo de tu consulta para un asesor quedó registrado en esta conversación. Escribe ‘menú’ para volver al inicio." };
      }
      if (atMenu && /^\d$/.test(trimmedMessage) && trimmedMessage !== "1") {
        return { intent: "GREETING", respuestaBot: "Elige 1, 2 o 3.\n\n" + menu() };
      }
      const menuMessage = atMenu && trimmedMessage === "1"
        ? "Consultar productos" : trimmedMessage;
      const preliminary = detectIntent(menuMessage);
      const naturalResponse = await this.catalogNlu.respond(menuMessage, context);
      if (naturalResponse) {
        context.lastIntent = naturalResponse.intent;
        context.updatedAt = new Date().toISOString();
        await this.contextStore.save(context);
        return naturalResponse;
      }
      const browsing = ["CATEGORIES", "CLASSES", "SUBCLASSES", "SUBCATEGORIES", "PRODUCTS", "PRODUCT_DETAIL", "CATALOG"].includes(context.flow ?? "");
      if (browsing && preliminary.intent !== "LIST_CATEGORIES" && normalizeText(trimmedMessage) !== "ver categorias" &&
        normalizeText(trimmedMessage) !== "consultar productos") {
        const categories = context.lastCategories ?? [];
        const path = context.categoryPath ?? (context.currentCategoryId
          ? categories.filter((item) => String(item.id) === context.currentCategoryId) : []);
        const number = /^\d+$/.test(trimmedMessage) ? Number(trimmedMessage) : NaN;
        const saveNavigation = async () => {
          context.categoryPath = path;
          context.currentCategoryId = path.length ? String(path[path.length - 1].id) : undefined;
          context.currentCategoryName = path.at(-1)?.name;
          context.updatedAt = new Date().toISOString();
          await this.contextStore.save(context);
        };
        // Recuperar conversaciones que quedaron en un listado vacío con la versión anterior.
        if (context.flow === "PRODUCTS" && !context.lastProducts.length && path.length > 2) {
          path.pop();
          context.flow = "SUBCLASSES";
          context.lastIntent = "LIST_SUBCATEGORIES";
          context.listingOffset = 0;
          context.selectedProduct = undefined;
          await saveNavigation();
        }
        if (number === 0 && (context.flow === "CATEGORIES" || context.flow === "CATALOG")) {
          context.flow = "MAIN_MENU";
          context.lastIntent = "GREETING";
          path.length = 0;
          context.selectedProduct = undefined;
          context.lastProducts = [];
          context.listingOffset = 0;
          await saveNavigation();
          return { intent: "GREETING", respuestaBot: menu() };
        }
        if (number === 0 && context.flow === "PRODUCTS" && !path.length) return this.respondToMessage(conversationId, "menú");
        if (context.flow === "PRODUCT_DETAIL") {
          if (number === 5 && context.selectedProduct) {
            if (!context.selectedProduct.slug) {
              context.selectedProduct = await this.api.getProduct(context.selectedProduct.id);
            }
            const url = this.api.getProductWebUrl(context.selectedProduct);
            await saveNavigation();
            if (!url) return { intent: "PRODUCT_DETAIL", respuestaBot:
              "El enlace de la tienda todavía no está disponible para este producto.\n\n3. Volver al listado de productos\n4. Volver a subclases" };
            const example = new URL(url).hostname.endsWith(".example");
            return { intent: "PRODUCT_DETAIL", respuestaBot:
              `${example ? "Enlace de ejemplo de Ciber Max" : "Compra en la tienda web"}:\n${context.selectedProduct.name}\n\n${url}${example ? "\n\nEste enlace es de ejemplo. La dirección real de la tienda está pendiente de configurar." : ""}\n\n3. Volver al listado de productos\n4. Volver a subclases` };
          }
          if (number === 1 && context.selectedProduct) {
            context.payment = undefined;
            context.delivery = undefined;
            context.deliveryMethod = undefined;
            context.flow = "DELIVERY_METHOD";
            context.lastIntent = "DELIVERY_METHOD";
            await saveNavigation();
            return { intent: "DELIVERY_METHOD", respuestaBot: deliveryMenu() };
          }
          if (number === 4 && path.length) {
            path.pop();
            context.flow = path.length > 1 ? "SUBCLASSES" : path.length ? "CLASSES" : "CATEGORIES";
            context.lastIntent = path.length ? "LIST_SUBCATEGORIES" : "LIST_CATEGORIES";
            context.selectedProduct = undefined;
            context.lastProducts = [];
            context.listingOffset = 0;
            await saveNavigation();
            return { intent: context.lastIntent, respuestaBot: path.length
              ? listSubcategories(path[path.length - 1], path.length > 1) : listCategories(categories) };
          }
          if (number !== 0 && number !== 3) return { intent: "PRODUCT_DETAIL", respuestaBot: context.selectedProduct
            ? productDetails(context.selectedProduct) : "Escribe 3 para volver al listado de productos." };
          context.flow = "PRODUCTS";
          context.lastIntent = "LIST_PRODUCTS";
          context.selectedProduct = undefined;
          await saveNavigation();
          return { intent: "LIST_PRODUCTS", respuestaBot: listProducts(context.lastProducts, context.listingOffset) };
        }
        if (context.flow === "PRODUCTS" && normalizeText(trimmedMessage) === "c") {
          // Desde los productos, conservar solo la categoría raíz para mostrar sus clases.
          path.splice(1);
          context.selectedProduct = undefined;
          context.lastProducts = [];
          context.listingOffset = 0;
          context.flow = path.length ? "CLASSES" : "CATEGORIES";
          context.lastIntent = path.length ? "LIST_SUBCATEGORIES" : "LIST_CATEGORIES";
          await saveNavigation();
          return { intent: context.lastIntent, respuestaBot: path.length
            ? listSubcategories(path[0]) : listCategories(categories) };
        }
        if (number === 0 && path.length) {
          path.pop();
          context.lastProducts = [];
          context.listingOffset = 0;
          context.flow = path.length > 1 ? "SUBCLASSES" : path.length ? "CLASSES" : "CATEGORIES";
          context.lastIntent = path.length ? "LIST_SUBCATEGORIES" : "LIST_CATEGORIES";
          await saveNavigation();
          return { intent: context.lastIntent, respuestaBot: path.length
            ? listSubcategories(path[path.length - 1], path.length > 1) : listCategories(categories) };
        }
        if (context.flow === "PRODUCTS") {
          if (Number.isSafeInteger(number) && number > context.listingOffset &&
            number <= Math.min(context.listingOffset + PAGE_SIZE, context.lastProducts.length)) {
            const product = await this.api.getProduct(context.lastProducts[number - 1].id);
            if (product.active === false) return { intent: "LIST_PRODUCTS", respuestaBot: "Este producto ya no está disponible. Elige otro producto del listado o escribe 0 para volver." };
            context.selectedProduct = product;
            context.flow = "PRODUCT_DETAIL";
            context.lastIntent = "PRODUCT_DETAIL";
            await saveNavigation();
            return { intent: "PRODUCT_DETAIL", respuestaBot: productDetails(context.selectedProduct) };
          }
          if (["ver mas", "m"].includes(normalizeText(trimmedMessage))) {
            const next = context.listingOffset + PAGE_SIZE;
            if (next >= context.lastProducts.length) {
              await saveNavigation();
              return { intent: "LIST_PRODUCTS", respuestaBot: `No hay más productos para mostrar.\n\n${productNavigation()}` };
            }
            context.listingOffset = next;
            await saveNavigation();
          }
          return { intent: "LIST_PRODUCTS", respuestaBot: context.lastProducts.length ? listProducts(context.lastProducts, context.listingOffset) : `No hay productos disponibles en esta subclase.\n\n${productNavigation()}` };
        }
        const options = path.length ? path[path.length - 1].subcategories ?? [] : categories;
        let category = Number.isSafeInteger(number) && number > 0 ? options[number - 1] : undefined;
        if (!category) return { intent: path.length ? "LIST_SUBCATEGORIES" : "LIST_CATEGORIES", respuestaBot: path.length
          ? listSubcategories(path[path.length - 1], path.length > 1)
          : "Elige un número de la lista de categorías o escribe ‘ver categorías’." };
        if (category.isLeaf === false && !category.subcategories) {
          category = await this.api.getCategory(category.id);
          options[number - 1] = category;
        }
        if (category.active === false) return { intent: "LIST_SUBCATEGORIES", respuestaBot: "La categoría ya no está disponible. Escribe ‘ver categorías’ para actualizar la lista." };
        const children = category.subcategories ?? [];
        // Categoría (nivel 1), clase (nivel 2), subclase (nivel 3). No saltar niveles.
        const products = path.length >= 2 && !children.length
          ? await this.api.getProductsByCategory(category.id) : undefined;
        if (products && !products.length) {
          context.flow = "SUBCLASSES";
          context.lastIntent = "LIST_SUBCATEGORIES";
          context.lastProducts = [];
          context.selectedProduct = undefined;
          context.listingOffset = 0;
          await saveNavigation();
          return { intent: "LIST_SUBCATEGORIES", respuestaBot:
            `No hay productos disponibles en ${category.name}. Escoge otra subclase.\n\n${listSubcategories(path[path.length - 1], true)}` };
        }
        path.push(category);
        context.lastProducts = products ?? [];
        context.listingOffset = 0;
        context.flow = products ? "PRODUCTS" : path.length > 1 ? "SUBCLASSES" : "CLASSES";
        context.lastIntent = products ? "LIST_PRODUCTS" : "LIST_SUBCATEGORIES";
        await saveNavigation();
        return { intent: context.lastIntent, respuestaBot: products
          ? `📂 Productos de ${category.name}:\n\n${products.length ? listProducts(products, 0) : `No hay productos disponibles en esta subclase.\n\n${productNavigation()}`}`
          : listSubcategories(category, path.length > 1) };
      }
      let catalog: { categories: Category[]; products: Product[] };

      if (preliminary.intent === "LIST_CATEGORIES") {
        catalog = { categories: await this.api.getCategories(), products: [] };
      } else if (preliminary.intent === "LIST_PRODUCTS" || preliminary.intent === "CHECK_PRICE" || preliminary.intent === "CHECK_STOCK" || preliminary.intent === "CHEAPEST_PRODUCT" || preliminary.intent === "MOST_EXPENSIVE_PRODUCT") {
        catalog = { categories: [], products: await this.api.getProducts() };
      } else if (preliminary.intent === "SHOW_MORE") {
        catalog = { categories: [], products: [] };
      } else {
        catalog = { categories: [], products: [] };
      }
      const detection = detectIntent(menuMessage, catalog.categories, catalog.products);
      let response: string;

      switch (detection.intent) {
        case "GREETING":
          response = menu();
          break;
        case "LIST_CATEGORIES": {
          context.flow = catalog.categories.length ? "CATEGORIES" : "MAIN_MENU";
          context.lastCategories = catalog.categories;
          context.categoryPath = [];
          context.catalogSearch = undefined;
          response = listCategories(catalog.categories);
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
