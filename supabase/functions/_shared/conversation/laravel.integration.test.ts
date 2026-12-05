import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { EcommerceApi } from "../api/ecommerce-api.ts";
import { ChatbotService } from "./chatbot-service.ts";
import { InMemoryContextStore } from "./context-store.ts";
import { searchProducts } from "../nlu/catalog-search.ts";

Deno.test({
  name: "integración Laravel NLU: tienes ssd sin signos sale del visor de pedidos y responde según el catálogo real",
  ignore: Deno.env.get("RUN_LARAVEL_INTEGRATION") !== "1",
  async fn() {
    const base = Deno.env.get("ECOMMERCE_API_BASE_URL");
    assert(base);
    const api = new EcommerceApi(base, 60000);
    const products = await api.getProducts();
    const expected = searchProducts("ssd", products).matches.map((match) => match.product);
    const contexts = new InMemoryContextStore();
    const bot = new ChatbotService(api, contexts);
    await bot.respond("integration:ssd", "Hola");
    await bot.respond("integration:ssd", "2");
    for (const query of ["tienes ssd", "¿Tienes SSD?", "TIENES, SSD.", "tines ssd",
      "Quiero comprar un SSD para mejorar mi computadora porque se demora mucho al abrir programas y quisiera saber las opciones disponibles"]) {
      const result = await bot.respond("integration:ssd", query);
      if (!expected.length) {
        assertEquals(result.intent, "SEARCH_PRODUCT", query);
        assertStringIncludes(result.respuestaBot, "No encontré productos");
        assert(!result.respuestaBot.includes("1. "));
        continue;
      }
      if (result.intent === "PRODUCT_DETAIL") {
        assertEquals(expected.length, 1);
        assertStringIncludes(result.respuestaBot, expected[0].name);
        continue;
      }
      assertEquals(result.intent, "LIST_PRODUCTS", query);
      const state = await contexts.get("integration:ssd");
      assertEquals(state?.flow, "PRODUCTS");
      assertEquals(state?.lastProducts.map((product) => product.id), expected.map((product) => product.id));
      for (const product of expected.slice(0, 4)) assertStringIncludes(result.respuestaBot, product.name);
      // El 0 de navegación no es un producto, incluso cuando hay menos de cuatro resultados.
      assertEquals((result.respuestaBot.match(/^[1-9]\d*\. /gm) ?? []).length, Math.min(4, expected.length));
    }
    console.log(`Consulta sin signos: ${expected.length} coincidencias reales; se muestran hasta 4.`);
  },
});

Deno.test({
  name: "integración Laravel NLU: reconoce impresora dentro de un relato largo y lista nombres reales",
  ignore: Deno.env.get("RUN_LARAVEL_INTEGRATION") !== "1",
  async fn() {
    const base = Deno.env.get("ECOMMERCE_API_BASE_URL");
    assert(base);
    const api = new EcommerceApi(base, 60000);
    const products = await api.getProducts();
    const expected = searchProducts("impresora", products).matches.map((match) => match.product);
    assert(expected.length > 1, "La prueba necesita varias impresoras reales");
    const store = new InMemoryContextStore();
    const bot = new ChatbotService(api, store);
    const result = await bot.respond("integration:story", "Hola estimados quisiera comprar una impresora para mi oficina porque necesito imprimir documentos de trabajo durante la semana y quisiera conocer las alternativas que tienen disponibles muchas gracias");
    assertEquals(result.intent, "LIST_PRODUCTS");
    assertEquals((await store.get("integration:story"))?.catalogSearch?.query, "impresora");
    assertEquals((await store.get("integration:story"))?.lastProducts.map((product) => product.id), expected.map((product) => product.id));
    for (const product of expected.slice(0, 4)) assertStringIncludes(result.respuestaBot, product.name);
    console.log(`Relato largo: ${expected.length} impresoras reales; se muestran hasta 4.`);
  },
});

Deno.test({
  name: "integración Laravel NLU: nombre real abre el detalle y consulta precio actualizado",
  ignore: Deno.env.get("RUN_LARAVEL_INTEGRATION") !== "1",
  async fn() {
    const base = Deno.env.get("ECOMMERCE_API_BASE_URL");
    assert(base);
    const requests: string[] = [];
    const api = new EcommerceApi(base, 60000, async (input, init) => {
      assertEquals(init?.method, "GET");
      const url = new URL(String(input));
      assert(/^\/api\/v1\/productos(?:\/[^/]+)?$/.test(url.pathname));
      requests.push(url.href);
      return fetch(input, init);
    });
    const products = await api.getProducts();
    const product = products.find((candidate) => products.filter((item) => item.name === candidate.name).length === 1);
    assert(product, "El catálogo debe proporcionar al menos un nombre inequívoco");
    const contexts = new InMemoryContextStore();
    const bot = new ChatbotService(api, contexts);
    let result = await bot.respond("integration:nlu:sku", product.name);
    if (result.intent === "LIST_PRODUCTS") {
      assertEquals((await contexts.get("integration:nlu:sku"))?.lastProducts[0]?.id, product.id);
      result = await bot.respond("integration:nlu:sku", "1");
    }
    assertEquals(result.intent, "PRODUCT_DETAIL");
    assertStringIncludes(result.respuestaBot, product.name);
    assertEquals((await contexts.get("integration:nlu:sku"))?.selectedProduct?.id, product.id);
    const quote = await bot.respond("integration:nlu:sku", "Cuánto cuesta");
    assertEquals(quote.intent, "CHECK_PRICE");
    assertStringIncludes(quote.respuestaBot, product.name);
    const endpoint = `${base.replace(/\/+$/, "")}/productos/${encodeURIComponent(String(product.id))}`;
    assertEquals(requests.filter((url) => url === endpoint).length, 2);
  },
});

// Opt-in: depende de la disponibilidad del ecommerce y nunca escribe en producción.
Deno.test({
  name: "integración Laravel: Hola → 1 muestra las categorías reales de ECOMMERCE_API_BASE_URL",
  ignore: Deno.env.get("RUN_LARAVEL_INTEGRATION") !== "1",
  async fn() {
    const baseUrl = Deno.env.get("ECOMMERCE_API_BASE_URL");
    assert(baseUrl, "Configura ECOMMERCE_API_BASE_URL para ejecutar la integración");
    const requests: string[] = [];
    let payload: { data: Array<{ id_categoria: number; nombre: string; activo: boolean; subcategorias: Array<{ id_categoria: number; nombre: string; activo: boolean }> }> } | undefined;
    const request: typeof fetch = async (input, init) => {
      requests.push(String(input));
      assertEquals(init?.method, "GET");
      const response = await fetch(input, init);
      assert(response.ok, `Laravel devolvió HTTP ${response.status}`);
      payload = await response.clone().json();
      return response;
    };
    const store = new InMemoryContextStore();
    // undefined utiliza la variable de entorno, sin inyectar categorías.
    const bot = new ChatbotService(new EcommerceApi(undefined, 60000, request), store);
    await bot.respond("integration:laravel", "Hola");
    const result = await bot.respond("integration:laravel", "1");
    assertEquals(requests, [`${baseUrl.trim().replace(/\/+$/, "")}/categorias?arbol=1&por_pagina=100`]);
    assertEquals(result.intent, "LIST_CATEGORIES");
    assert(payload && Array.isArray(payload.data));
    const active = payload.data.filter((category) => category.activo);
    assert(active.length > 0, "Laravel debe devolver categorías activas reales");
    active.forEach((category, index) => assertStringIncludes(result.respuestaBot, `${index + 1}. ${category.nombre}`));
    assertEquals(result.respuestaBot, `📂 Estas son nuestras categorías disponibles:\n\n${active.map((category, index) => `${index + 1}. ${category.nombre}`).join("\n")}\n\n0. Regresar al menú\n\n👉 Elige un número.`);
    const context = await store.get("integration:laravel");
    assertEquals(context?.lastCategories?.map((category) => category.id), active.map((category) => category.id_categoria));
    assertEquals(context?.flow, "CATEGORIES");
    console.log(result.respuestaBot);
    const selected = await bot.respond("integration:laravel", "1");
    const children = active[0].subcategorias.filter((child) => child.activo);
    assert(children.length > 0);
    assertEquals(selected.intent, "LIST_SUBCATEGORIES");
    assertEquals(selected.respuestaBot, `💻 Clases de ${active[0].nombre}:\n\n${children.map((child, index) => `${index + 1}. ${child.nombre}`).join("\n")}\n\n0. Regresar a categorías\n\n👉 Elige una clase.\n\nN. Regresar al menú`);
    assertEquals((await store.get("integration:laravel"))?.currentCategoryId, String(active[0].id_categoria));
    console.log(selected.respuestaBot);
    assertEquals(await bot.respond("integration:laravel", "0"), result);
    assertEquals(requests.length, 1);
  },
});

Deno.test({
  name: "integración Laravel: navega hasta la hoja de un producto real y muestra solo sus productos",
  ignore: Deno.env.get("RUN_LARAVEL_INTEGRATION") !== "1",
  async fn() {
    const base = Deno.env.get("ECOMMERCE_API_BASE_URL")?.replace(/\/+$/, "");
    assert(base);
    const response = await fetch(`${base}/productos`);
    assert(response.ok);
    const raw = await response.json();
    const product = raw.data.find((item: { activo: boolean }) => item.activo);
    assert(product?.subcategoria?.categoria);
    const store = new InMemoryContextStore();
    const bot = new ChatbotService(new EcommerceApi(undefined, 60000), store);
    const id = "integration:products";
    await bot.respond(id, "Hola");
    await bot.respond(id, "1");
    const roots = (await store.get(id))?.lastCategories ?? [];
    const parentId = product.subcategoria.categoria.id_categoria;
    const rootIndex = roots.findIndex((root) => root.subcategories?.some((child) => String(child.id) === String(parentId)));
    assert(rootIndex >= 0);
    await bot.respond(id, String(rootIndex + 1));
    const parentIndex = roots[rootIndex].subcategories!.findIndex((child) => String(child.id) === String(parentId));
    const subclasses = await bot.respond(id, String(parentIndex + 1));
    assertStringIncludes(subclasses.respuestaBot, "Subclases de");
    const selectedClass = (await store.get(id))?.categoryPath?.at(-1);
    const subclassIndex = selectedClass?.subcategories?.findIndex((child) => String(child.id) === String(product.id_categoria));
    assert(subclassIndex !== undefined && subclassIndex >= 0);
    const result = await bot.respond(id, String(subclassIndex + 1));
    assertEquals(result.intent, "LIST_PRODUCTS");
    assertStringIncludes(result.respuestaBot, product.nombre);
    const context = await store.get(id);
    assertEquals(context?.currentCategoryId, String(product.id_categoria));
    assert(context?.lastProducts.length);
    assert(context.lastProducts.every((item) => String(item.categoryId) === String(product.id_categoria)));
    console.log(result.respuestaBot);
    const detail = await bot.respond(id, "1");
    assertEquals(detail.intent, "PRODUCT_DETAIL");
    assertStringIncludes(detail.respuestaBot, context.lastProducts[0].name);
    if (context.lastProducts[0].description) assertStringIncludes(detail.respuestaBot, "📝 *Descripción:*");
    assertStringIncludes(detail.respuestaBot, "3. Volver al listado de productos");
    assertEquals((await store.get(id))?.selectedProduct?.id, context.lastProducts[0].id);
    console.log(detail.respuestaBot);
    assertEquals((await bot.respond(id, "0")).intent, "LIST_PRODUCTS");
  },
});
