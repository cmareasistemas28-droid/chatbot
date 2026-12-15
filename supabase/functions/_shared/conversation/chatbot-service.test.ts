import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { EcommerceApi } from "../api/ecommerce-api.ts";
import { ChatbotService } from "./chatbot-service.ts";
import { InMemoryContextStore } from "./context-store.ts";

Deno.test("Consultar productos muestra solo categorías sin navegar a productos", async () => {
  const requests: string[] = [];
  const api = new EcommerceApi("https://api.test/api/v1/", 1000, async (input) => {
    requests.push(String(input));
    return Response.json({ data: String(input).includes("/categorias?")
      ? [{ id_categoria: 13, nombre: "Periféricos", activo: true }]
      : [{ id: 4, name: "Mouse", categoryId: 13, price: 30, stock: 5 }] });
  });
  const bot = new ChatbotService(api, new InMemoryContextStore());
  const listing = await bot.respond("test", "Consultar productos");
  assertEquals(listing.intent, "LIST_CATEGORIES");
  assertStringIncludes(listing.respuestaBot, "1. Periféricos");
  assertEquals(requests, ["https://api.test/api/v1/categorias?arbol=1&por_pagina=100"]);
  const invalid = await bot.respond("test", "9");
  assertStringIncludes(invalid.respuestaBot, "Elige un número");
  const selected = await bot.respond("test", "1");
  assertEquals(selected.intent, "LIST_SUBCATEGORIES");
  assertStringIncludes(selected.respuestaBot, "Clases de Periféricos");
  assertEquals(requests, ["https://api.test/api/v1/categorias?arbol=1&por_pagina=100"]);
});

Deno.test("la opción 1 del saludo abre categorías", async () => {
  const api = new EcommerceApi("https://api.test", 1000, async () => Response.json({ data: [] }));
  const bot = new ChatbotService(api, new InMemoryContextStore());
  await bot.respond("test", "hola");
  assertEquals((await bot.respond("test", "1")).intent, "LIST_CATEGORIES");
});

Deno.test("fallo HTTP devuelve mensaje amigable y registra diagnóstico", async () => {
  const api = new EcommerceApi("https://api.test", 1000, async () => new Response("", { status: 503 }));
  const bot = new ChatbotService(api, new InMemoryContextStore());
  const original = console.error;
  const errors: unknown[][] = [];
  console.error = (...args: unknown[]) => { errors.push(args); };
  try {
    const result = await bot.respond("test", "Consultar productos");
    assertEquals(result.intent, "ERROR");
    assertStringIncludes(result.respuestaBot, "Inténtalo nuevamente");
    assertEquals(errors.length, 1);
  } finally { console.error = original; }
});

Deno.test("saludos con mayúsculas y signos muestran el menú exacto sin consultar catálogo", async () => {
  const api = new EcommerceApi("https://api.test", 1000, () => { throw new Error("No debe consultar API"); });
  const store = new InMemoryContextStore();
  const bot = new ChatbotService(api, store);
  const expected = "*¡Hola! 👋🤖 Bienvenido a la tienda (Ciber-Max) 🛒💻*\n\n¡Qué gusto saludarte! 💚 Soy tu asistente virtual y estoy aquí para ayudarte a encontrar lo que necesitas, consultar tu pedido o hablar con un asesor. 🤝\n\n¿En qué puedo ayudarte hoy? 😊\n\n1. Explorar productos y comprar.\n2. Consultar pedido o problema.\n3. Hablar con un asesor.\n\n👉 *Elige un número.*";
  for (const greeting of ["Hola", "¡HOLA! 👋", "bUeNaS!!!", "¡Buenos días!", "Buenas tardes", "BUENAS NOCHES", "¿Qué tal?", "Saludos", "hoal", "holaa"]) {
    assertEquals(await bot.respond("greeting", greeting), { intent: "GREETING", respuestaBot: expected });
    assertEquals((await store.get("greeting"))?.flow, "MAIN_MENU");
  }
});

Deno.test("opciones 2 y 3 guardan el flujo y detalles y permiten volver al menú", async () => {
  const api = new EcommerceApi("https://api.test", 1000, () => { throw new Error("No debe consultar API"); });
  const store = new InMemoryContextStore();
  for (const [option, intent] of [["2", "ORDER_SUPPORT"], ["3", "CONTACT_ADVISOR"]] as const) {
    const bot = new ChatbotService(api, store);
    await bot.respond(option, "Hola");
    const start = await bot.respond(option, option);
    assertEquals(start.intent, intent);
    assertStringIncludes(start.respuestaBot, option === "2" ? "código de pedido o DNI" : "motivo");
    assertEquals((await store.get(option))?.supportRequest?.status, "awaiting_details");
    // Una nueva instancia retoma el estado guardado.
    const resumed = new ChatbotService(api, store);
    const details = "Pedido 123: necesito ayuda";
    assertEquals((await resumed.respond(option, details)).intent, intent);
    assertEquals((await store.get(option))?.supportRequest?.details, option === "2" ? undefined : details);
    assertEquals((await store.get(option))?.supportRequest?.status, option === "2" ? "awaiting_details" : "recorded");
    assertEquals((await resumed.respond(option, "MENÚ")).intent, "GREETING");
    assertEquals((await store.get(option))?.flow, "MAIN_MENU");
  }
});

Deno.test("números inválidos mantienen el menú y el catálogo conserva su selección", async () => {
  const store = new InMemoryContextStore();
  const api = new EcommerceApi("https://api.test", 1000, async (url) => Response.json({ data:
    String(url).includes("/categorias?") ? [{ id_categoria: 7, nombre: "Gaming", activo: true }] : [] }));
  const bot = new ChatbotService(api, store);
  await bot.respond("menu", "Hola");
  assertStringIncludes((await bot.respond("menu", "9")).respuestaBot, "Elige 1, 2 o 3");
  assertEquals((await bot.respond("menu", "1")).intent, "LIST_CATEGORIES");
  assertEquals((await bot.respond("menu", "1")).intent, "LIST_SUBCATEGORIES");
  assertEquals((await store.get("menu"))?.lastCategories?.[0].id, 7);
});

Deno.test("opción 1 maneja catálogo vacío y permite reintentar sin salir del menú", async () => {
  const store = new InMemoryContextStore();
  const api = new EcommerceApi("https://api.test", 1000, async () => Response.json({ data: [] }));
  const bot = new ChatbotService(api, store);
  await bot.respond("empty", "Hola");
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await bot.respond("empty", "1");
    assertEquals(result.intent, "LIST_CATEGORIES");
    assertStringIncludes(result.respuestaBot, "no hay categorías disponibles");
    assertEquals((await store.get("empty"))?.lastCategories, []);
    assertEquals((await store.get("empty"))?.flow, "MAIN_MENU");
  }
});

Deno.test("opción 1 maneja error de conexión y conserva el menú para reintentar", async () => {
  const store = new InMemoryContextStore();
  let calls = 0;
  const api = new EcommerceApi("https://api.test", 1000, async () => {
    calls++;
    throw new TypeError("Connection refused");
  });
  const bot = new ChatbotService(api, store);
  await bot.respond("network", "Hola");
  const original = console.error;
  const errors: unknown[][] = [];
  console.error = (...args: unknown[]) => { errors.push(args); };
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await bot.respond("network", "1");
      assertEquals(result.intent, "ERROR");
      assertStringIncludes(result.respuestaBot, "Inténtalo nuevamente");
      assertEquals((await store.get("network"))?.flow, "MAIN_MENU");
    }
    assertEquals(calls, 2);
    assertEquals(errors.length, 2);
  } finally { console.error = original; }
});

Deno.test("Hola → 1 muestra solo categorías principales y guarda el listado sin consultar products", async () => {
  const requests: string[] = [];
  const store = new InMemoryContextStore();
  const api = new EcommerceApi("https://api.test/api/v1/", 1000, async (url, init) => {
    requests.push(String(url));
    assertEquals(String(url), "https://api.test/api/v1/categorias?arbol=1&por_pagina=100");
    assertEquals(init?.method, "GET");
    return Response.json({ data: [
      { id_categoria: 1, nombre: "Cómputo", activo: true, subcategorias: [{ id_categoria: 2, nombre: "Laptops", activo: true }] },
      { id_categoria: 6, nombre: "Componentes", activo: true },
      { id_categoria: 99, nombre: "Oculta", activo: false },
    ] });
  });
  const bot = new ChatbotService(api, store);
  await bot.respond("only-categories", "Hola");
  const result = await bot.respond("only-categories", "1");
  assertEquals(result.respuestaBot, "📂 Estas son nuestras categorías disponibles:\n\n1. Cómputo\n2. Componentes\n\n0. Regresar al menú\n\n👉 Elige un número.");
  assertEquals(requests, ["https://api.test/api/v1/categorias?arbol=1&por_pagina=100"]);
  const context = await store.get("only-categories");
  assertEquals(context?.lastCategories?.map((category) => category.id), [1, 6]);
  assertEquals(context?.lastProducts, []);
  assertEquals(context?.lastIntent, "LIST_CATEGORIES");
  assertEquals(context?.flow, "CATEGORIES");
  await bot.respond("only-categories", "1");
  assertEquals(requests, ["https://api.test/api/v1/categorias?arbol=1&por_pagina=100"]);
});

Deno.test("la etiqueta Explorar productos y comprar consulta solo categorías y conserva los IDs", async () => {
  for (const option of ["1", "1. Explorar productos y comprar", "Explorar productos y comprar."]) {
    const urls: string[] = [];
    const store = new InMemoryContextStore();
    const api = new EcommerceApi("https://api.test/api/v1/", 1000, async (input, init) => {
      urls.push(String(input));
      assertEquals(init?.method, "GET");
      assertEquals(String(input), "https://api.test/api/v1/categorias?arbol=1&por_pagina=100");
      return Response.json({ data: [{
        id_categoria: 42, codigo: "NO-MOSTRAR", nombre: "Categoría dinámica", slug: "slug-interno",
        descripcion: "Descripción interna", activo: true,
        subcategorias: [{ id_categoria: 43, nombre: "Subcategoría oculta" }],
      }] });
    });
    const bot = new ChatbotService(api, store);
    assertEquals((await bot.respond("label", "Hola")).intent, "GREETING");
    const result = await bot.respond("label", option);
    assertEquals(result.intent, "LIST_CATEGORIES");
    assertEquals(result.respuestaBot, "📂 Estas son nuestras categorías disponibles:\n\n1. Categoría dinámica\n\n0. Regresar al menú\n\n👉 Elige un número.");
    assertEquals(urls, ["https://api.test/api/v1/categorias?arbol=1&por_pagina=100"]);
    assertEquals((await store.get("label"))?.lastCategories?.[0].id, 42);
  }
});

Deno.test("navega por orden e ID, vuelve con 0 y nunca consulta productos", async () => {
  const urls: string[] = [];
  const store = new InMemoryContextStore();
  const api = new EcommerceApi("https://api.test/api/v1/", 1000, async (url) => {
    urls.push(String(url));
    assertEquals(String(url), "https://api.test/api/v1/categorias?arbol=1&por_pagina=100");
    return Response.json({ data: [
      { id_categoria: 42, nombre: "Cómputo", subcategorias: [
        { id_categoria: 91, nombre: "Laptops" }, { id_categoria: 92, nombre: "Monitores" },
        { id_categoria: 93, nombre: "Oculta", activo: false },
      ] },
      { id_categoria: 70, nombre: "Redes", subcategorias: [] },
    ] });
  });
  const bot = () => new ChatbotService(api, store);
  await bot().respond("navigation", "Hola");
  const categories = await bot().respond("navigation", "1");
  assertEquals((await store.get("navigation"))?.flow, "CATEGORIES");
  const subcategories = await bot().respond("navigation", "1");
  assertEquals(subcategories, { intent: "LIST_SUBCATEGORIES", respuestaBot:
    "💻 Clases de Cómputo:\n\n1. Laptops\n2. Monitores\n\n0. Regresar a categorías\n\n👉 Elige una clase.\n\nN. Regresar al menú" });
  assertEquals((await store.get("navigation"))?.currentCategoryId, "42");
  assertEquals((await store.get("navigation"))?.flow, "CLASSES");
  for (const message of ["99", "ver productos"]) {
    assertEquals((await bot().respond("navigation", message)).respuestaBot, subcategories.respuestaBot);
  }
  assertEquals(await bot().respond("navigation", "0"), categories);
  assertEquals((await store.get("navigation"))?.flow, "CATEGORIES");
  assertEquals((await store.get("navigation"))?.currentCategoryId, undefined);
  assertStringIncludes((await bot().respond("navigation", "99")).respuestaBot, "Elige un número");
  assertStringIncludes((await bot().respond("navigation", "2")).respuestaBot, "no hay clases disponibles");
  assertEquals((await store.get("navigation"))?.currentCategoryId, "70");
  assertEquals(urls, ["https://api.test/api/v1/categorias?arbol=1&por_pagina=100"]);
  assertEquals((await bot().respond("navigation", "Hola")).intent, "GREETING");
  assertEquals((await store.get("navigation"))?.flow, "MAIN_MENU");
});

Deno.test("categoría → clases → subclases → productos sin saltar niveles", async () => {
  const urls: string[] = [];
  const store = new InMemoryContextStore();
  const api = new EcommerceApi("https://api.test/api/v1/", 1000, async (url) => {
    urls.push(String(url));
    if (new URL(String(url)).pathname.endsWith("/categorias")) return Response.json({ data: [{
      id_categoria: 4, nombre: "Informática", hijos: [{ id_categoria: 22, nombre: "Impresión", hijos: [
        { id_categoria: 91, nombre: "Multifuncionales", hijos: [] },
        { id_categoria: 92, nombre: "Láser", hijos: [] },
      ] }],
    }] });
    assertEquals(new URL(String(url)).pathname, "/api/v1/productos");
    return Response.json({data: new URL(String(url)).searchParams.get("id_categoria") === "91"
      ? [{id_producto: 8, id_categoria: 91, nombre: "Impresora", precio_final: 850, stock_libre: 5}] : []});
  });
  const bot = () => new ChatbotService(api, store);
  await bot().respond("levels", "Hola");
  const categories = await bot().respond("levels", "1");
  const classes = await bot().respond("levels", "1");
  assertStringIncludes(classes.respuestaBot, "Clases de Informática");
  assertStringIncludes(classes.respuestaBot, "1. Impresión");
  assertEquals((await store.get("levels"))?.flow, "CLASSES");
  const subclasses = await bot().respond("levels", "1");
  assertStringIncludes(subclasses.respuestaBot, "Subclases de Impresión");
  assertStringIncludes(subclasses.respuestaBot, "1. Multifuncionales");
  assertStringIncludes(subclasses.respuestaBot, "0. Regresar a clases");
  assertEquals((await store.get("levels"))?.flow, "SUBCLASSES");
  assertEquals((await store.get("levels"))?.currentCategoryId, "22");
  assertEquals(urls.length, 1); // Ninguna petición de productos antes de elegir una subclase.
  assertEquals((await bot().respond("levels", "99")).respuestaBot, subclasses.respuestaBot);
  assertEquals((await bot().respond("levels", "0")).respuestaBot, classes.respuestaBot);
  assertEquals((await bot().respond("levels", "0")).respuestaBot, categories.respuestaBot);
  await bot().respond("levels", "1");
  await bot().respond("levels", "1");
  const products = await bot().respond("levels", "1");
  assertEquals(products.intent, "LIST_PRODUCTS");
  assertStringIncludes(products.respuestaBot, "Impresora");
  assertEquals(urls[1], "https://api.test/api/v1/productos?id_categoria=91&por_pagina=100");
  assertEquals((await store.get("levels"))?.currentCategoryId, "91");
  assertEquals((await bot().respond("levels", "0")).respuestaBot, subclasses.respuestaBot);
  assertStringIncludes((await bot().respond("levels", "2")).respuestaBot, "No hay productos disponibles");
});
Deno.test("elegir producto muestra ficha y 0 vuelve a la misma página del listado", async () => {
  const store = new InMemoryContextStore();
  const products = Array.from({ length: 7 }, (_, index) => ({ id: 100 + index, name: `Producto ${index + 1}`,
    price: 80, stock: 3, description: "Descripción real del catálogo", brand: "Marca", sku: `SKU-${index}`,
    categoryName: "Impresión", unit: "Unidad", warrantyMonths: 12, imageUrl: "https://api.test/producto.jpg" }));
  await store.save({ conversationId: "detail", flow: "PRODUCTS", lastProducts: products, listingOffset: 0,
    categoryPath: [{ id: 22, name: "Impresión" }], updatedAt: new Date().toISOString() });
  const api = new EcommerceApi("https://api.test", 1000, async (url) => {
    assertEquals(String(url), "https://api.test/productos/105");
    return Response.json({ data: { ...products[5], garantia_meses: 12, unidad_medida: { nombre: "Unidad" }, imagenes: [{ es_principal: true, url: "https://api.test/producto.jpg" }] } });
  });
  const bot = () => new ChatbotService(api, store);
  assertEquals((await bot().respond("detail", "99")).intent, "LIST_PRODUCTS");
  assertEquals((await bot().respond("detail", "6")).intent, "LIST_PRODUCTS");
  await bot().respond("detail", "ver más");
  const result = await bot().respond("detail", "6");
  assertEquals(result.intent, "PRODUCT_DETAIL");
  for (const text of ["Producto 6", "S/ 80.00", "3 unidades", "Impresión", "12 meses", "Descripción real del catálogo", "https://api.test/producto.jpg", "3. Volver al listado de productos"]) {
    assertStringIncludes(result.respuestaBot, text);
  }
  assertStringIncludes(result.respuestaBot, "📋 *Información del producto:*\n🏷️ *Marca:* Marca\n🗂️ *Subcategoría:* Impresión\n🛡️ *Garantía:* 12 meses");
  assertEquals(result.respuestaBot.includes("SKU-5"), false);
  assertEquals(result.respuestaBot.includes("Unidad de venta"), false);
  for (const label of ["🛍️ *Producto 6*", "💰 *Precio:*", "📦 *Stock:*", "🏷️ *Marca:*", "🗂️ *Subcategoría:*", "🛡️ *Garantía:*", "📝 *Descripción:*", "🖼️ *Foto del producto:*"]) {
    assertStringIncludes(result.respuestaBot, label);
  }
  assertEquals((await store.get("detail"))?.selectedProduct?.id, 105);
  assertEquals((await store.get("detail"))?.flow, "PRODUCT_DETAIL");
  const back = await bot().respond("detail", "0");
  assertEquals(back.intent, "LIST_PRODUCTS");
  assertStringIncludes(back.respuestaBot, "6. Producto 6");
  assertEquals((await store.get("detail"))?.listingOffset, 4);
  assertEquals((await store.get("detail"))?.flow, "PRODUCTS");
});

Deno.test("ficha sin campos opcionales muestra mensaje sin inventar información", async () => {
  const store = new InMemoryContextStore();
  await store.save({ conversationId: "minimal", flow: "PRODUCTS", lastProducts: [{ id: 9, name: "Producto", price: 10, stock: 0 }], listingOffset: 0, updatedAt: new Date().toISOString() });
  const bot = new ChatbotService(new EcommerceApi("https://api.test", 1000, async () => Response.json({ data: { id_producto: 9, nombre: "Producto", precio_final: 10, stock_libre: 0 } })), store);
  const result = await bot.respond("minimal", "1");
  assertEquals(result.intent, "PRODUCT_DETAIL");
  assertStringIncludes(result.respuestaBot, "Descripción no disponible");
  assertEquals(result.respuestaBot.includes("undefined"), false);
  assertEquals(result.respuestaBot.includes("Garantía:"), false);
});

Deno.test("páginas de 4 productos: M avanza, selección conserva número, N abre menú", async () => {
  const store = new InMemoryContextStore();
  const products = Array.from({ length: 20 }, (_, i) => ({ id: 50 + i, name: `Artículo ${i + 1}`, price: 10, stock: 2 }));
  await store.save({ conversationId: "pages", flow: "PRODUCTS", lastProducts: products, listingOffset: 0,
    categoryPath: [{ id: 1, name: "Informática", subcategories: [{ id: 22, name: "Impresión" }] }, { id: 22, name: "Impresión" }],
    updatedAt: new Date().toISOString() });
  const bot = () => new ChatbotService(new EcommerceApi("https://api.test", 1000, async (url) => {
    assertEquals(String(url), "https://api.test/productos/54");
    return Response.json({ data: products[4] });
  }), store);
  const first = await bot().respond("pages", "ver productos");
  assertEquals((first.respuestaBot.match(/^\d+\. Artículo /gm) ?? []).length, 4);
  assertStringIncludes(first.respuestaBot, "4. Artículo 4");
  assertEquals(first.respuestaBot.includes("5. Artículo"), false);
  assertStringIncludes(first.respuestaBot, "¿Te interesa alguno? Escribe el número del producto para ver sus características y comprarlo.");
  for (const text of ["M. Ver más productos", "N. Ir al menú principal", "0. Volver a subclases"]) assertStringIncludes(first.respuestaBot, text);
  assertEquals(first.respuestaBot.includes("Volver a clases"), false);
  assertEquals(first.respuestaBot.split("0. Volver a subclases").length, 2);
  const second = await bot().respond("pages", "m");
  assertStringIncludes(second.respuestaBot, "5. Artículo 5");
  assertStringIncludes(second.respuestaBot, "8. Artículo 8");
  assertEquals((second.respuestaBot.match(/^\d+\. Artículo /gm) ?? []).length, 4);
  assertEquals((await bot().respond("pages", "5")).intent, "PRODUCT_DETAIL");
  assertEquals((await store.get("pages"))?.selectedProduct?.id, 54);
  assertEquals((await bot().respond("pages", "0")).respuestaBot, second.respuestaBot);
  for (let page = 0; page < 3; page++) await bot().respond("pages", "M");
  assertEquals((await store.get("pages"))?.listingOffset, 16);
  assertStringIncludes((await bot().respond("pages", "M")).respuestaBot, "No hay más productos");
  assertEquals((await store.get("pages"))?.listingOffset, 16);
  assertEquals((await bot().respond("pages", "0")).intent, "LIST_SUBCATEGORIES");
  assertEquals((await bot().respond("pages", "N")).intent, "GREETING");
  assertEquals((await store.get("pages"))?.flow, "MAIN_MENU");
});

Deno.test("selección 1 consulta el ID del primer producto y muestra solo su detalle actualizado", async () => {
  const store = new InMemoryContextStore();
  await store.save({ conversationId: "fresh", flow: "PRODUCTS", lastProducts: [
    { id: 40, name: "Nombre antiguo", price: 10, stock: 2 },
    { id: 90, name: "Otro producto", price: 20, stock: 1 },
  ], listingOffset: 0, updatedAt: new Date().toISOString() });
  const urls: string[] = [];
  const api = new EcommerceApi("https://api.test/api/v1/", 1000, async (url, init) => {
    urls.push(String(url));
    assertEquals(init?.method, "GET");
    return Response.json({ data: { id_producto: 40, nombre: "Producto actualizado", precio_final: 25,
      stock_libre: 3, descripcion: "Características obtenidas del detalle Laravel", activo: true,
      imagenes: [{ es_principal: true, url: "https://api.test/foto.jpg" }] } });
  });
  const result = await new ChatbotService(api, store).respond("fresh", "1");
  assertEquals(urls, ["https://api.test/api/v1/productos/40"]);
  assertEquals(result.intent, "PRODUCT_DETAIL");
  assertStringIncludes(result.respuestaBot, "Producto actualizado");
  assertStringIncludes(result.respuestaBot, "S/ 25.00");
  assertStringIncludes(result.respuestaBot, "Características obtenidas del detalle Laravel");
  assertStringIncludes(result.respuestaBot, "https://api.test/foto.jpg");
  assertEquals(result.respuestaBot.includes("Otro producto"), false);
  assertEquals((await store.get("fresh"))?.selectedProduct?.id, 40);
});

Deno.test("Ref: P-<id> abre la ficha con precio y stock del servidor", async () => {
  const urls: string[] = [];
  const api = new EcommerceApi("https://api.test", 1000, async (url) => {
    urls.push(String(url));
    return Response.json({ data: { id_producto: 165, nombre: "Producto del servidor",
      precio_final: 69, stock_libre: 4, descripcion: "Detalle real", activo: true } });
  });
  const store = new InMemoryContextStore();
  const result = await new ChatbotService(api, store).respond(
    "referencia",
    "Hola 👋 Quiero comprar este producto: Producto viejo · Precio: S/ 1.00 · Ref: P-165",
  );
  assertEquals(urls, ["https://api.test/productos/165"]);
  assertEquals(result.intent, "PRODUCT_DETAIL");
  for (const text of ["Producto del servidor", "S/ 69.00", "4 unidades", "Detalle real", "1. Comprar ahora"]) {
    assertStringIncludes(result.respuestaBot, text);
  }
  assertEquals(result.respuestaBot.includes("S/ 1.00"), false);
  assertEquals((await store.get("referencia"))?.selectedProduct?.id, 165);
  assertEquals((await store.get("referencia"))?.flow, "PRODUCT_DETAIL");
});

Deno.test("Ref: P-<id> de producto inactivo no abre la compra", async () => {
  const api = new EcommerceApi("https://api.test", 1000, async () =>
    Response.json({ data: { id_producto: 165, nombre: "Producto viejo", precio_final: 1,
      stock_libre: 0, activo: false } }));
  const result = await new ChatbotService(api, new InMemoryContextStore()).respond(
    "inactivo", "Quiero comprar este producto · Ref: P-165",
  );
  assertEquals(result.intent, "SEARCH_PRODUCT");
  assertStringIncludes(result.respuestaBot, "ya no está disponible");
});

Deno.test("fallo del detalle conserva el listado y permite reintentar la selección", async () => {
  const store = new InMemoryContextStore();
  await store.save({ conversationId: "detail-error", flow: "PRODUCTS", lastProducts: [{ id: 40, name: "Producto", price: 10, stock: 1 }], listingOffset: 0, updatedAt: new Date().toISOString() });
  const api = new EcommerceApi("https://api.test", 1000, async () => new Response(null, { status: 503 }));
  const original = console.error;
  console.error = () => {};
  try {
    assertEquals((await new ChatbotService(api, store).respond("detail-error", "1")).intent, "ERROR");
    assertEquals((await store.get("detail-error"))?.flow, "PRODUCTS");
    assertEquals((await store.get("detail-error"))?.selectedProduct, undefined);
  } finally { console.error = original; }
});

Deno.test("detalle muestra menú solicitado y permite volver con 3 o 4", async () => {
  const store = new InMemoryContextStore();
  const product = { id: 40, name: "Impresora", price: 25, stock: 3 };
  const root = { id: 4, name: "Informática", subcategories: [{ id: 22, name: "Impresión" }] };
  const state = { conversationId: "actions", flow: "PRODUCT_DETAIL" as const, selectedProduct: product,
    lastProducts: [product], listingOffset: 0, categoryPath: [root, root.subcategories[0]], lastCategories: [root],
    updatedAt: new Date().toISOString() };
  const bot = () => new ChatbotService(new EcommerceApi("https://api.test"), store);
  await store.save(structuredClone(state));
  const detail = await bot().respond("actions", "99");
  assertStringIncludes(detail.respuestaBot, "¿Qué deseas hacer?\n\n1. Comprar ahora\n2. Comprar mediante un asesor atención 8 am a 9 pm\n3. Volver al listado de productos\n4. Volver a subclases");
  const listing = await bot().respond("actions", "3");
  assertEquals(listing.intent, "LIST_PRODUCTS");
  assertStringIncludes(listing.respuestaBot, "1. Impresora");
  assertEquals((await store.get("actions"))?.flow, "PRODUCTS");
  await store.save(structuredClone(state));
  const categories = await bot().respond("actions", "4");
  assertEquals(categories.intent, "LIST_SUBCATEGORIES");
  assertStringIncludes(categories.respuestaBot, "Clases de Informática");
  assertEquals((await store.get("actions"))?.currentCategoryId, "4");
  assertEquals((await store.get("actions"))?.selectedProduct, undefined);
});

Deno.test("Comprar ahora abre el menú de entrega y conserva producto y estado", async () => {
  const store = new InMemoryContextStore();
  const product = { id: 40, name: "Impresora", price: 850, stock: 5 };
  await store.save({ conversationId: "checkout", flow: "PRODUCT_DETAIL", selectedProduct: product,
    lastProducts: [product], listingOffset: 0, updatedAt: new Date().toISOString() });
  const api = new EcommerceApi("https://api.test", 1000, () => { throw new Error("No debe consultar el catálogo"); });
  const bot = () => new ChatbotService(api, store);
  const expected = { intent: "DELIVERY_METHOD", respuestaBot: "¡Perfecto! 🙌 Ahora elige cómo deseas recibir tu pedido.\n\n🚚 ¿Qué método de entrega prefieres?\n\n1. 🏬 Recojo en tienda\n2. 🛵 Delivery\n\nN. Volver al menú principal" };
  assertEquals(await bot().respond("checkout", "1"), expected);
  assertEquals((await store.get("checkout"))?.flow, "DELIVERY_METHOD");
  assertEquals((await store.get("checkout"))?.lastIntent, "DELIVERY_METHOD");
  assertEquals((await store.get("checkout"))?.selectedProduct, product);
  assertEquals(await bot().respond("checkout", "99"), expected);
  assertEquals((await bot().respond("checkout", "N")).intent, "GREETING");
});

Deno.test("Recojo en tienda muestra los medios de pago y conserva producto y estado", async () => {
  const store = new InMemoryContextStore();
  const product = { id: 40, name: "Impresora", price: 850, stock: 5 };
  await store.save({ conversationId: "pickup", flow: "PRODUCT_DETAIL", selectedProduct: product,
    lastProducts: [product], listingOffset: 0, updatedAt: new Date().toISOString() });
  const api = new EcommerceApi("https://api.test", 1000, () => { throw new Error("No debe consultar catálogo"); });
  const bot = () => new ChatbotService(api, store);
  assertEquals((await bot().respond("pickup", "1")).intent, "DELIVERY_METHOD");
  const result = await bot().respond("pickup", "1");
  assertEquals(result, { intent: "PICKUP_PAYMENT", respuestaBot: "🛍️ *Producto:* Impresora\n💰 *Total a pagar (incluye IGV):* 👉 *S/ 850.00* 👈\n\n\n💳 *PAGUE POR ESTOS MEDIOS:*\n\n📱 *Yape y Plin:* 99999999\n\n👤 *Titular banco:* Ciber Max\n\n🏦 *BCP:* 123423423412\n🏦 *Interbank:* 123234231\n\n📸 Una vez realizado el pago, envía la captura.\n🪪 Escribe tu *DNI o RUC* para continuar.\n\n⚠️ *Importante:* Después de enviar tu captura de pago y tu DNI o RUC, la verificación puede tardar unos minutos.\n\nN. Ir al menú principal" });
  const context = await store.get("pickup");
  assertEquals(context?.flow, "PICKUP_PAYMENT");
  assertEquals(context?.deliveryMethod, "pickup");
  assertEquals(context?.selectedProduct, product);
  assertStringIncludes((await bot().respond("pickup", "consulta")).respuestaBot, "la foto del pago y tu DNI");
  assertEquals((await bot().respond("pickup", "N")).intent, "GREETING");
});

Deno.test("listado de categorías incluye 0 para volver al menú principal", async () => {
  const store = new InMemoryContextStore();
  let calls = 0;
  const api = new EcommerceApi("https://api.test", 1000, async () => {
    calls++;
    return Response.json({data: [{id_categoria: 4, nombre: "Informática", hijos: []}]});
  });
  const bot = () => new ChatbotService(api, store);
  const greeting = await bot().respond("categories-back", "Hola");
  const listing = await bot().respond("categories-back", "1");
  assertEquals(listing.respuestaBot, "📂 Estas son nuestras categorías disponibles:\n\n1. Informática\n\n0. Regresar al menú\n\n👉 Elige un número.");
  assertEquals(await bot().respond("categories-back", "0"), greeting);
  const context = await store.get("categories-back");
  assertEquals(context?.flow, "MAIN_MENU");
  assertEquals(context?.lastIntent, "GREETING");
  assertEquals(context?.categoryPath, []);
  assertEquals(context?.currentCategoryId, undefined);
  assertEquals(calls, 1);
});

Deno.test("cada estado ofrece volver al menú y N funciona sin consultar Laravel", async () => {
  const states = ["MAIN_MENU", "CATEGORIES", "CLASSES", "SUBCLASSES", "SUBCATEGORIES", "PRODUCTS", "PRODUCT_DETAIL", "DELIVERY_METHOD", "PICKUP_PAYMENT", "ORDER_SUPPORT", "CONTACT_ADVISOR"] as const;
  const store = new InMemoryContextStore();
  const api = new EcommerceApi("https://api.test", 1000, () => { throw new Error("N no consulta la API"); });
  const product = {id: 8, name: "Impresora", price: 850, stock: 1};
  for (const state of states) {
    await store.save({conversationId: state, flow: state, selectedProduct: product, lastProducts: [product], listingOffset: 0,
      lastCategories: [{id:4,name:"Informática",subcategories:[{id:22,name:"Impresión",subcategories:[]}]}],
      categoryPath: state === "CATEGORIES" || state === "MAIN_MENU" ? [] : [{id:4,name:"Informática",subcategories:[]}],
      updatedAt: new Date().toISOString()});
    const bot = () => new ChatbotService(api, store);
    const result = await bot().respond(state, "99");
    assertEquals((result.respuestaBot.match(/(?:0|N)\. (?:(?:Volver|Ir) al menú principal|Regresar al menú)/g) ?? []).length,
      result.intent === "GREETING" ? 0 : 1);
    const main = await bot().respond(state, "n");
    assertEquals(main.intent, "GREETING");
    assertEquals(main.respuestaBot.includes("Volver al menú principal"), false);
    assertEquals((await store.get(state))?.flow, "MAIN_MENU");
    assertEquals((await store.get(state))?.categoryPath, []);
    assertEquals((await store.get(state))?.selectedProduct, undefined);
  }
});

Deno.test("mensajes vacíos y fallos de API también ofrecen volver al menú", async () => {
  const store = new InMemoryContextStore();
  const bot = new ChatbotService(new EcommerceApi("https://api.test", 1000, async () => new Response(null, {status:503})), store);
  assertStringIncludes((await bot.respond("empty-input", "")).respuestaBot, "N. Volver al menú principal");
  const original = console.error;
  console.error = () => {};
  try {
    assertStringIncludes((await bot.respond("failure", "Consultar productos")).respuestaBot, "N. Volver al menú principal");
    assertEquals((await bot.respond("failure", "N")).intent, "GREETING");
  } finally { console.error = original; }
});

Deno.test("subclase sin productos permite elegir otra directamente y conserva el estado", async () => {
  const store = new InMemoryContextStore();
  const root = {id:1,name:"Audio",subcategories:[]};
  const categoryClass = {id:7,name:"Parlante",subcategories:[
    {id:28,name:"Parlante Pasivo",subcategories:[]},
    {id:29,name:"Parlante Activo",subcategories:[]},
  ]};
  await store.save({conversationId:"empty-subclass",flow:"SUBCLASSES",categoryPath:[root,categoryClass],
    currentCategoryId:"7",lastProducts:[],listingOffset:0,updatedAt:new Date().toISOString()});
  const requested: string[] = [];
  const api = new EcommerceApi("https://api.test/api/v1/", 1000, async (url) => {
    requested.push(String(url));
    const id = new URL(String(url)).searchParams.get("id_categoria");
    return Response.json({data: id === "28" ? [] : [{id_producto:40,id_categoria:29,nombre:"Parlante amplificado",precio_final:200,stock_libre:2}]});
  });
  const bot = () => new ChatbotService(api, store);
  const empty = await bot().respond("empty-subclass", "1");
  assertEquals(empty.intent,"LIST_SUBCATEGORIES");
  assertStringIncludes(empty.respuestaBot,"No hay productos disponibles en Parlante Pasivo. Escoge otra subclase.");
  assertStringIncludes(empty.respuestaBot,"1. Parlante Pasivo\n2. Parlante Activo");
  assertEquals(empty.respuestaBot.includes("0. Volver a subclases"),false);
  assertStringIncludes(empty.respuestaBot,"N. Regresar al menú");
  assertEquals((await store.get("empty-subclass"))?.flow,"SUBCLASSES");
  assertEquals((await store.get("empty-subclass"))?.currentCategoryId,"7");
  assertEquals((await store.get("empty-subclass"))?.categoryPath?.length,2);
  const populated = await bot().respond("empty-subclass","2");
  assertEquals(populated.intent,"LIST_PRODUCTS");
  assertStringIncludes(populated.respuestaBot,"Parlante amplificado");
  assertEquals((await store.get("empty-subclass"))?.currentCategoryId,"29");
  assertEquals(requested,["https://api.test/api/v1/productos?id_categoria=28&por_pagina=100","https://api.test/api/v1/productos?id_categoria=29&por_pagina=100"]);
});

Deno.test("conversación anterior con productos vacíos interpreta el siguiente número como subclase", async () => {
  const store = new InMemoryContextStore();
  const leaf = {id:28,name:"Pasivo",subcategories:[]};
  const parent = {id:7,name:"Parlante",subcategories:[leaf,{id:29,name:"Activo",subcategories:[]}]};
  await store.save({conversationId:"old-empty",flow:"PRODUCTS",categoryPath:[{id:1,name:"Audio"},parent,leaf],
    currentCategoryId:"28",lastProducts:[],listingOffset:0,updatedAt:new Date().toISOString()});
  const api = new EcommerceApi("https://api.test",1000,async (url)=>{
    assertEquals(String(url),"https://api.test/productos?id_categoria=29&por_pagina=100");
    return Response.json({data:[{id_producto:40,id_categoria:29,nombre:"Activo",precio_final:100,stock_libre:1}]});
  });
  const response = await new ChatbotService(api,store).respond("old-empty","2");
  assertEquals(response.intent,"LIST_PRODUCTS");
  assertEquals((await store.get("old-empty"))?.currentCategoryId,"29");
});

Deno.test("opción 5 envía el enlace del producto seleccionado y conserva navegación", async () => {
  const previous = Deno.env.get("ECOMMERCE_PRODUCT_URL_TEMPLATE");
  Deno.env.set("ECOMMERCE_PRODUCT_URL_TEMPLATE", "https://cibermax.example/productos/{slug}");
  const store = new InMemoryContextStore();
  const product = {id:40,slug:"impresora-hp-40",name:"Impresora HP",price:850,stock:2};
  await store.save({conversationId:"web-buy",flow:"PRODUCT_DETAIL",selectedProduct:product,
    lastProducts:[product],listingOffset:0,updatedAt:new Date().toISOString()});
  const api = new EcommerceApi("https://api.test",1000,()=>{throw new Error("No debe consultar API para un slug guardado");});
  const bot = ()=>new ChatbotService(api,store);
  try {
    assertStringIncludes((await bot().respond("web-buy","99")).respuestaBot,"5. Comprar desde la página web");
    const result = await bot().respond("web-buy","5");
    assertStringIncludes(result.respuestaBot,"https://cibermax.example/productos/impresora-hp-40");
    assertStringIncludes(result.respuestaBot,"Este enlace es de ejemplo");
    assertStringIncludes(result.respuestaBot,"N. Volver al menú principal");
    assertEquals((await store.get("web-buy"))?.flow,"PRODUCT_DETAIL");
    assertEquals((await store.get("web-buy"))?.selectedProduct?.id,40);
    assertEquals((await bot().respond("web-buy","3")).intent,"LIST_PRODUCTS");
  } finally {
    if(previous === undefined) Deno.env.delete("ECOMMERCE_PRODUCT_URL_TEMPLATE");
    else Deno.env.set("ECOMMERCE_PRODUCT_URL_TEMPLATE",previous);
  }
});
