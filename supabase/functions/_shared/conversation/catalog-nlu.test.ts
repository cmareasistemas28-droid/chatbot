import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { EcommerceApi } from "../api/ecommerce-api.ts";
import { ChatbotService } from "./chatbot-service.ts";
import { InMemoryContextStore } from "./context-store.ts";

function setup(
  extra: Array<Record<string, unknown>> = [],
  now: () => number = Date.now,
) {
  const data: Array<Record<string, unknown>> = [
    {
      id_producto: 11,
      id_categoria: 3,
      nombre: "SSD Kingston NV2 1TB M.2 NVMe",
      marca: { nombre: "Kingston" },
      sku: "K-NV2-1TB",
      codigo_barras: "1234567890123",
      precio_final: 200,
      stock_libre: 3,
      descripcion: "SSD NVMe M.2 para PC",
      imagen_principal: { url: "https://api.test/ssd.jpg" },
    },
    {
      id_producto: 12,
      id_categoria: 3,
      nombre: "SSD Kingston NV2 2TB M.2 NVMe",
      marca: { nombre: "Kingston" },
      sku: "K-NV2-2TB",
      precio_final: 400,
      stock_libre: 2,
    },
    {
      id_producto: 13,
      id_categoria: 3,
      nombre: "SSD Kingston NV2 500GB M.2 NVMe",
      marca: { nombre: "Kingston" },
      sku: "K-NV2-500GB",
      precio_final: 100,
      stock_libre: 2,
    },
    {
      id_producto: 14,
      id_categoria: 3,
      nombre: "SSD Kingston NV3 1TB M.2 NVMe",
      marca: { nombre: "Kingston" },
      sku: "K-NV3-1TB",
      precio_final: 220,
      stock_libre: 1,
    },
    {
      id_producto: 21,
      id_categoria: 7,
      nombre: "Memoria USB Kingston 32GB",
      marca: { nombre: "Kingston" },
      sku: "USB-32",
      precio_final: 30,
      stock_libre: 8,
    },
    {
      id_producto: 31,
      id_categoria: 8,
      nombre: "Impresora Epson EcoTank L3110",
      marca: { nombre: "Epson" },
      sku: "EPSON-L3110",
      precio_final: 740,
      stock_libre: 5,
    },
    ...extra,
  ];
  const categories = [{
    id_categoria: 1,
    nombre: "Informática",
    hijos: [
      {
        id_categoria: 2,
        nombre: "Almacenamiento",
        hijos: [{ id_categoria: 3, nombre: "SSD", hijos: [] }, {
          id_categoria: 7,
          nombre: "USB",
          hijos: [],
        }],
      },
      {
        id_categoria: 6,
        nombre: "Impresión",
        hijos: [{ id_categoria: 8, nombre: "Multifuncionales", hijos: [] }],
      },
    ],
  }];
  const requests: string[] = [];
  const api = new EcommerceApi(
    "https://api.test/api/v1/",
    1000,
    async (input, init) => {
      const url = new URL(String(input));
      requests.push(url.href);
      assertEquals(init?.method, "GET");
      if (url.pathname === "/api/v1/categorias") {
        assertEquals([...url.searchParams.keys()].sort(), [
          "arbol",
          "por_pagina",
        ]);
        return Response.json({ data: categories });
      }
      if (url.pathname === "/api/v1/productos") {
        assert(
          [...url.searchParams.keys()].every((key) =>
            ["id_categoria", "por_pagina"].includes(key)
          ),
        );
        const scope = url.searchParams.get("id_categoria");
        return Response.json({
          data: scope && scope !== "1" && scope !== "2"
            ? data.filter((product) => String(product.id_categoria) === scope)
            : data,
        });
      }
      assert(
        /^\/api\/v1\/productos\/\d+$/.test(url.pathname),
        `Ruta no integrada: ${url}`,
      );
      const id = url.pathname.split("/").at(-1);
      const product = data.find((product) =>
        String(product.id_producto) === id
      );
      return product
        ? Response.json({ data: product })
        : Response.json({}, { status: 404 });
    },
    now,
  );
  const store = new InMemoryContextStore();
  return {
    data,
    requests,
    api,
    store,
    bot: () => new ChatbotService(api, store),
  };
}

Deno.test("variantes de búsqueda devuelven cuatro productos reales de la dependencia sin seleccionar uno arbitrariamente", async () => {
  const { bot, store, requests } = setup();
  for (
    const message of [
      "QUIERO UN SSD!!!",
      "quiero un ssd",
      "Deseo un SSD",
      "Necesito comprar un SSD",
      "Estoy buscando un SSD",
      "Venden SSD",
      "Tienen SSD",
      "tienes ssd",
      "¿Tienes SSD?",
      "TIENES, SSD.",
      "tines ssd",
      "tinen ssd",
      "quiero comprar un ssd",
      "Hola quisiera comprar un ssd para mejorar mi computadora porque últimamente trabaja muy lenta y me gustaría conocer sus alternativas",
      "Muéstrame los SSD",
      "Hola, quiero un SSD",
    ]
  ) {
    const result = await bot().respond(message, message);
    assertEquals(result.intent, "LIST_PRODUCTS", message);
    assertStringIncludes(
      result.respuestaBot,
      "1. SSD Kingston NV2 1TB M.2 NVMe\n💰 Precio: S/ 200.00\n📦 Stock: 3 unidades\n🏷️ Marca: Kingston",
    );
    assertEquals((result.respuestaBot.match(/^\d+\. SSD /gm) ?? []).length, 4);
    assertEquals((await store.get(message))?.selectedProduct, undefined);
    assertEquals(
      (await store.get(message))?.lastProducts.map((product) => product.id),
      [11, 12, 13, 14],
    );
    assertEquals((await store.get(message))?.flow, "PRODUCTS");
  }
  assertEquals(requests, ["https://api.test/api/v1/productos?por_pagina=100"]);
});

Deno.test("relato largo con memoria RAM devuelve únicamente nombres RAM y conserva el criterio al paginar", async () => {
  const extra = Array.from({ length: 6 }, (_, index) => ({
    id_producto: 200 + index,
    nombre: `Memoria RAM línea ${index + 1} DDR4`,
    precio_final: 80 + index,
    stock_libre: 2,
  }));
  const { bot, store } = setup(extra);
  const message =
    "Hola buenas tardes necesito el una memoria ram para mejorar mi computadora porque se demora bastante al abrir los programas y quisiera saber cuáles tienen disponibles";
  const result = await bot().respond("ram-story", message);
  assertEquals(result.intent, "LIST_PRODUCTS");
  assertEquals(
    (result.respuestaBot.match(/^\d+\. Memoria RAM/gm) ?? []).length,
    4,
  );
  assertEquals(
    (await store.get("ram-story"))?.lastProducts.map((product) => product.id),
    [200, 201, 202, 203, 204, 205],
  );
  assertEquals(
    (await store.get("ram-story"))?.catalogSearch?.query,
    "memoria ram",
  );
  assertEquals((await store.get("ram-story"))?.selectedProduct, undefined);
  const more = await bot().respond("ram-story", "M");
  assertStringIncludes(more.respuestaBot, "5. Memoria RAM línea 5");
  assertEquals((await store.get("ram-story"))?.listingOffset, 4);
  const detail = await bot().respond("ram-story", "5");
  assertEquals(detail.intent, "PRODUCT_DETAIL");
  assertEquals((await store.get("ram-story"))?.selectedProduct?.id, 204);
});

Deno.test("tienes ssd inicia una búsqueda desde el menú o una consulta de pedidos sin exigir signos", async () => {
  for (
    const query of [
      "tienes ssd",
      "¿Tienes SSD?",
      "TIENES, SSD.",
      "tines ssd",
      "tinen ssd",
    ]
  ) {
    for (
      const steps of [
        ["Hola"],
        ["Hola", "2"],
        ["Hola", "2", "PED-000125"],
        ["Hola", "2", "12345678", "3"],
      ]
    ) {
      const { bot, store } = setup();
      for (const step of steps) await bot().respond("availability", step);
      const result = await bot().respond("availability", query);
      assertEquals(
        result.intent,
        "LIST_PRODUCTS",
        `${steps.join(" → ")} → ${query}`,
      );
      assertStringIncludes(result.respuestaBot, "SSD Kingston NV2 1TB");
      assertEquals((await store.get("availability"))?.flow, "PRODUCTS");
    }
  }
});

Deno.test("si Laravel no ofrece SSD, la búsqueda responde sin inventar resultados aunque tenga errores", async () => {
  const { bot, data } = setup();
  data.splice(0, 4);
  await bot().respond("no-ssd", "2");
  for (const query of ["tienes ssd", "tines ssd", "¿TIENES, SSD?"]) {
    const result = await bot().respond("no-ssd", query);
    assertEquals(result.intent, "SEARCH_PRODUCT");
    assertStringIncludes(result.respuestaBot, "No encontré productos");
    assertEquals(result.respuestaBot.includes("1. SSD"), false);
  }
});

Deno.test("modelos numéricos y palabras parciales encuentran nombres en todo el catálogo sin usar SKU ni barras", async () => {
  for (const query of ["3110", "epson impres", "eco tank l3110"]) {
    const { bot, store } = setup();
    const result = await bot().respond(query, query);
    assert(["PRODUCT_DETAIL", "LIST_PRODUCTS"].includes(result.intent), query);
    const state = (await store.get(query))!;
    assertEquals(state.selectedProduct?.id ?? state.lastProducts[0]?.id, 31);
  }
  for (const query of ["SKU K-NV2-1TB", "1234567890123"]) {
    const { bot, store } = setup();
    assertEquals((await bot().respond(query, query)).intent, "SEARCH_PRODUCT");
    assertEquals((await store.get(query))?.selectedProduct, undefined);
  }
});

Deno.test("una búsqueda por nombre ignora la categoría actual y encuentra productos de otras categorías", async () => {
  const { bot, store, requests } = setup();
  for (const message of ["Hola", "1", "1", "1", "1"]) {
    await bot().respond("global", message);
  }
  assertEquals((await store.get("global"))?.currentCategoryId, "3");
  const result = await bot().respond("global", "tienes impresoras");
  assertEquals(result.intent, "LIST_PRODUCTS");
  assertEquals(
    (await store.get("global"))?.lastProducts.map((product) => product.id),
    [31],
  );
  assertEquals(
    requests.at(-1),
    "https://api.test/api/v1/productos?por_pagina=100",
  );
  assertEquals((await store.get("global"))?.currentCategoryId, undefined);
});

Deno.test("productos nuevos con nombres no predefinidos aparecen al renovar el catálogo", async () => {
  let time = 0;
  const { bot, data, store } = setup([], () => time);
  await bot().respond("new-name", "quiero SSD");
  data.push({
    id_producto: 91,
    nombre: "Anemómetro digital L900",
    precio_final: 100,
    stock_libre: 2,
  });
  time = 31_001;
  const result = await bot().respond("new-name", "anemometro");
  assertEquals(result.intent, "LIST_PRODUCTS");
  assertEquals(
    (await store.get("new-name"))?.lastProducts.map((product) => product.id),
    [91],
  );
  assert(!result.respuestaBot.includes("%"));
});

Deno.test("la búsqueda no usa precio ni descripción para cambiar relevancia o completar coincidencias", async () => {
  const { bot, data, store } = setup([{
    id_producto: 99,
    nombre: "Equipo de oficina",
    descripcion: "Impresora Epson EcoTank L3110",
    precio_final: 1,
    stock_libre: 8,
  }]);
  data[0].precio_final = 9999;
  data[2].precio_final = 1;
  const result = await bot().respond("by-name", "SSD más barato");
  assertEquals(result.intent, "LIST_PRODUCTS");
  assertEquals(
    (await store.get("by-name"))?.lastProducts.map((product) => product.id),
    [11, 12, 13, 14],
  );
  const printer = await bot().respond("by-name", "Impresora Epson");
  assert(["PRODUCT_DETAIL", "LIST_PRODUCTS"].includes(printer.intent));
  assert(!printer.respuestaBot.includes("Equipo de oficina"));
});

Deno.test("después de boleta o factura, tienes impresoras abre una búsqueda nueva en recojo y delivery", async () => {
  for (const delivery of ["pickup", "delivery"]) {
    for (const receipt of ["1", "2"]) {
      for (
        const query of [
          "tienes impresoras",
          "tines impresoras",
          "¿TIENES, IMPRESORAS?",
          "tienes monitores",
        ]
      ) {
        const { bot, store } = setup();
        const id = `${delivery}-${receipt}`;
        await bot().respond(id, "Quiero impresora Epson L3110");
        await bot().respond(id, "1");
        await bot().respond(id, delivery === "pickup" ? "1" : "2");
        if (delivery === "delivery") {
          await bot().respond(
            id,
            "Junín / Huancayo / Chilca / Dirección de entrega",
          );
        }
        await bot().respond(id, receipt === "1" ? "12345678" : "20123456789", {
          id: "payment-proof",
        });
        assertEquals(
          (await bot().respond(id, receipt)).intent,
          "RECEIPT_COMPLETE",
        );
        const payment = structuredClone((await store.get(id))?.payment);
        const response = await bot().respond(id, query);
        if (query === "tienes monitores") {
          assertEquals(response.intent, "SEARCH_PRODUCT");
          assertStringIncludes(response.respuestaBot, "No encontré productos");
        } else {
          assertEquals(response.intent, "LIST_PRODUCTS");
          assertStringIncludes(
            response.respuestaBot,
            "1. Impresora Epson EcoTank L3110",
          );
          assertEquals((await store.get(id))?.flow, "PRODUCTS");
          assertEquals(
            (await store.get(id))?.catalogSearch?.query,
            "impresoras",
          );
        }
        assert(!response.respuestaBot.includes("Gracias por tu compra"));
        assertEquals((await store.get(id))?.selectedProduct, undefined);
        assertEquals((await store.get(id))?.payment, payment);
      }
    }
  }
});

Deno.test("marca, modelo y capacidad inequívocos abren directamente el detalle actualizado sin navegar por categorías", async () => {
  for (
    const query of [
      "Quiero un SSD Kingston NV2 de 1TB",
      "1TB NV2 Kingston SSD",
      "NV2 1TB",
    ]
  ) {
    const { bot, store, requests } = setup();
    const result = await bot().respond("specific", query);
    assertEquals(result.intent, "PRODUCT_DETAIL");
    for (
      const text of [
        "SSD Kingston NV2 1TB",
        "S/ 200.00",
        "3 unidades",
        "Kingston",
        "SSD NVMe M.2 para PC",
        "https://api.test/ssd.jpg",
      ]
    ) assertStringIncludes(result.respuestaBot, text);
    assertEquals(requests, [
      "https://api.test/api/v1/productos?por_pagina=100",
      "https://api.test/api/v1/productos/11",
    ]);
    assertEquals((await store.get("specific"))?.selectedProduct?.id, 11);
  }
});

Deno.test("marca y producto con errores leves se resuelven sin aproximar un modelo distinto", async () => {
  const { bot, store } = setup();
  const misspelled = await bot().respond("brand-typo", "tines ssd kignston");
  assertEquals(misspelled.intent, "LIST_PRODUCTS");
  assertStringIncludes(misspelled.respuestaBot, "SSD Kingston");
  assertEquals(
    (await bot().respond("typo", "quiero una impresroa epsom L3110")).intent,
    "PRODUCT_DETAIL",
  );
  assertEquals((await store.get("typo"))?.selectedProduct?.id, 31);
  const absent = await bot().respond("typo", "SSD Kingston NV9 1TB");
  assertStringIncludes(absent.respuestaBot, "No encontré productos");
  assertEquals((await store.get("typo"))?.selectedProduct, undefined);
});

Deno.test("productos parecidos se listan y una consulta de precio ambigua pide selección", async () => {
  const { bot, store, requests } = setup([{
    id_producto: 15,
    id_categoria: 3,
    nombre: "SSD Kingston NV2 1TB edición especial",
    marca: { nombre: "Kingston" },
    precio_final: 230,
    stock_libre: 1,
  }]);
  const result = await bot().respond("ambiguous", "SSD Kingston NV2 1TB");
  assertEquals(result.intent, "LIST_PRODUCTS");
  assertEquals((await store.get("ambiguous"))?.lastProducts.length, 2);
  assertEquals((await store.get("ambiguous"))?.selectedProduct, undefined);
  assertStringIncludes(
    (await bot().respond("ambiguous", "Cuánto cuesta")).respuestaBot,
    "Elige un número",
  );
  assertEquals(requests, ["https://api.test/api/v1/productos?por_pagina=100"]);
});

Deno.test("el segundo → precio y stock frescos → otra capacidad conservan la intención y los IDs", async () => {
  const { bot, data, requests, store } = setup();
  await bot().respond("followup", "Quiero un SSD");
  assertEquals(
    (await bot().respond("followup", "El segundo")).intent,
    "PRODUCT_DETAIL",
  );
  assertEquals((await store.get("followup"))?.selectedProduct?.id, 12);
  data[1].precio_final = 450;
  data[1].stock_libre = 0;
  assertStringIncludes(
    (await bot().respond("followup", "Cuánto cuesta")).respuestaBot,
    "S/ 450.00",
  );
  assertStringIncludes(
    (await bot().respond("followup", "disponibilidad")).respuestaBot,
    "0 unidades",
  );
  const capacity = await bot().respond("followup", "Tienen de 2TB");
  assertEquals(capacity.intent, "PRODUCT_DETAIL");
  assertStringIncludes(capacity.respuestaBot, "NV2 2TB");
  assertEquals(
    requests.filter((url) => new URL(url).pathname.endsWith("/productos"))
      .length,
    1,
  );
  assertEquals(
    requests.filter((url) => url.endsWith("/productos/12")).length,
    4,
  );
});

Deno.test("una nueva capacidad reemplaza a la anterior en lugar de exigir ambas", async () => {
  const { bot, store } = setup();
  await bot().respond("capacity", "Quiero un SSD Kingston NV2 de 1TB");
  await bot().respond("capacity", "Tienen de 2TB");
  assertEquals((await store.get("capacity"))?.selectedProduct?.id, 12);
  assertStringIncludes(
    (await bot().respond("capacity", "ese producto")).respuestaBot,
    "NV2 2TB",
  );
});

Deno.test("más productos y ordinales respetan páginas de cuatro y permiten volver y regresar al menú", async () => {
  const extra = Array.from(
    { length: 6 },
    (_, i) => ({
      id_producto: 40 + i,
      id_categoria: 3,
      nombre: `SSD unidad ${i}`,
      precio_final: 100,
      stock_libre: 1,
    }),
  );
  const { bot, store } = setup(extra);
  await bot().respond("pages-nlu", "Quiero SSD");
  await bot().respond("pages-nlu", "Muéstrame más");
  assertEquals((await store.get("pages-nlu"))?.listingOffset, 4);
  const expected = (await store.get("pages-nlu"))?.lastProducts[5].id;
  await bot().respond("pages-nlu", "El segundo");
  assertEquals((await store.get("pages-nlu"))?.selectedProduct?.id, expected);
  assertEquals(
    (await bot().respond("pages-nlu", "Volver")).intent,
    "LIST_PRODUCTS",
  );
  assertEquals((await store.get("pages-nlu"))?.listingOffset, 4);
  assertEquals(
    (await bot().respond("pages-nlu", "Regresar")).intent,
    "GREETING",
  );
});

Deno.test("clases y subclases usan la categoría y la clase del contexto sin descargar productos", async () => {
  const { bot, requests, store } = setup();
  await bot().respond("hierarchy", "Hola");
  await bot().respond("hierarchy", "1");
  await bot().respond("hierarchy", "1");
  assertStringIncludes(
    (await bot().respond("hierarchy", "Qué clases tiene esta categoría"))
      .respuestaBot,
    "Clases de Informática",
  );
  await bot().respond("hierarchy", "1");
  assertStringIncludes(
    (await bot().respond("hierarchy", "Qué opciones hay dentro de esta clase"))
      .respuestaBot,
    "Subclases de Almacenamiento",
  );
  assertEquals(
    (await store.get("hierarchy"))?.categoryPath?.map((category) =>
      category.id
    ),
    [1, 2],
  );
  assertEquals(
    (await bot().respond("hierarchy", "Regresar")).intent,
    "LIST_SUBCATEGORIES",
  );
  assertEquals((await store.get("hierarchy"))?.flow, "CLASSES");
  assertEquals(requests, [
    "https://api.test/api/v1/categorias?arbol=1&por_pagina=100",
  ]);
});

Deno.test("nombres aproximados navegan el árbol y reutilizan el filtro id_categoria existente", async () => {
  const { bot, requests, store } = setup();
  await bot().respond("names", "Hola");
  await bot().respond("names", "muestrame las categorias");
  await bot().respond("names", "Imformatica");
  assertEquals((await store.get("names"))?.currentCategoryId, "1");
  await bot().respond("names", "Almacenamieto");
  assertEquals((await store.get("names"))?.currentCategoryId, "2");
  assertEquals((await bot().respond("names", "SSD")).intent, "LIST_PRODUCTS");
  assertEquals(
    requests.at(-1),
    "https://api.test/api/v1/productos?id_categoria=3&por_pagina=100",
  );
  assertEquals((await store.get("names"))?.currentCategoryId, "3");
  assertEquals(
    (await bot().respond("names", "muestrame los productos de esta categoria"))
      .intent,
    "LIST_PRODUCTS",
  );
  assertEquals(
    requests.at(-1),
    "https://api.test/api/v1/productos?id_categoria=1&por_pagina=100",
  );
});

Deno.test("nombres de categoría y clase explícitos funcionan y faltas de contexto piden aclaración", async () => {
  const { bot, store, requests } = setup();
  const missing = await bot().respond("missing", "Quiero ver las subclases");
  assertStringIncludes(missing.respuestaBot, "Primero selecciona");
  assertEquals(requests, []);
  assertStringIncludes(
    (await bot().respond("named", "Muéstrame las clases de Informática"))
      .respuestaBot,
    "Clases de Informática",
  );
  assertEquals((await store.get("named"))?.currentCategoryId, "1");
  assertStringIncludes(
    (await bot().respond("named", "Muéstrame las subclases de Almacenamiento"))
      .respuestaBot,
    "Subclases de Almacenamiento",
  );
  assertEquals((await store.get("named"))?.currentCategoryId, "2");
});

Deno.test("precio y stock ausentes no se convierten en cero ni se inventan", async () => {
  const { bot, data } = setup();
  delete data[0].precio_final;
  delete data[0].stock_libre;
  const result = await bot().respond("missing-values", "SSD Kingston NV2 1TB");
  assertStringIncludes(result.respuestaBot, "Precio no disponible");
  assertStringIncludes(result.respuestaBot, "stock no disponible");
  assertStringIncludes(
    (await bot().respond("missing-values", "Cuánto cuesta")).respuestaBot,
    "Precio no disponible",
  );
  assertStringIncludes(
    (await bot().respond("missing-values", "stock")).respuestaBot,
    "stock no disponible",
  );
});

Deno.test("consultas vacías de entidades y precio sin selección no descargan el catálogo", async () => {
  const { bot, requests } = setup();
  for (const message of ["quiero", "deseo comprar", "Cuánto cuesta", "stock"]) {
    const result = await bot().respond(message, message);
    assert(result.intent !== "PRODUCT_DETAIL");
  }
  assertEquals(requests, []);
});

Deno.test("conversaciones y canales conservan productos distintos y menú principal limpia la búsqueda", async () => {
  const { bot, store } = setup();
  await bot().respond("whatsapp:1", "SSD Kingston NV2 1TB");
  await bot().respond("messenger:1", "Impresora Epson EcoTank L3110");
  assertEquals((await store.get("whatsapp:1"))?.selectedProduct?.id, 11);
  assertEquals((await store.get("messenger:1"))?.selectedProduct?.id, 31);
  assertStringIncludes(
    (await bot().respond("whatsapp:1", "Cuánto cuesta")).respuestaBot,
    "200.00",
  );
  assertStringIncludes(
    (await bot().respond("messenger:1", "Cuánto cuesta")).respuestaBot,
    "740.00",
  );
  await bot().respond("whatsapp:1", "Menú principal");
  assertEquals((await store.get("whatsapp:1"))?.catalogSearch, undefined);
  assertEquals((await store.get("messenger:1"))?.selectedProduct?.id, 31);
});

Deno.test("búsqueda no interfiere con captura de pago ni cambia los identificadores del pedido", async () => {
  const { bot, store, requests } = setup();
  await store.save({
    conversationId: "payment-protected",
    flow: "PICKUP_PAYMENT",
    lastProducts: [],
    listingOffset: 0,
    updatedAt: new Date().toISOString(),
  });
  assertEquals(
    (await bot().respond("payment-protected", "Quiero SSD")).intent,
    "PICKUP_PAYMENT",
  );
  assertEquals((await store.get("payment-protected"))?.flow, "PICKUP_PAYMENT");
  assertEquals(requests, []);
});

Deno.test("tienes ssd se conserva como texto del reporte o asesoría cuando se están capturando detalles", async () => {
  for (const option of ["1", "2"]) {
    const { bot, store, requests } = setup();
    await bot().respond("support", "2");
    await bot().respond("support", "PED-000125");
    await bot().respond("support", option);
    const response = await bot().respond("support", "tienes ssd");
    assertEquals(response.intent, "ORDER_DETAIL");
    assertEquals(
      (await store.get("support"))?.supportRequest?.details,
      "PED-000125: tienes ssd",
    );
    assertEquals(requests, []);
  }
});

Deno.test("pedir más renueva búsquedas caducadas y muestra la página con precios nuevos", async () => {
  let time = 0;
  const extra = Array.from(
    { length: 4 },
    (_, index) => ({
      id_producto: 40 + index,
      id_categoria: 3,
      nombre: `SSD unidad ${index}`,
      precio_final: 100,
      stock_libre: 1,
    }),
  );
  const { bot, data, store, requests } = setup(extra, () => time);
  await bot().respond("expired", "Quiero SSD");
  const state = (await store.get("expired"))!;
  state.catalogSearch!.updatedAt = "2000-01-01T00:00:00.000Z";
  await store.save(state);
  time = 31_000;
  data.forEach((product) => {
    product.precio_final = 999;
  });
  const result = await bot().respond("expired", "Muéstrame más");
  assertStringIncludes(result.respuestaBot, "S/ 999.00");
  assertEquals((await store.get("expired"))?.listingOffset, 4);
  assertEquals(
    requests.filter((url) => new URL(url).pathname.endsWith("/productos"))
      .length,
    2,
  );
});

Deno.test("una subclase elegida por nombre sin productos mantiene sus opciones y explica el resultado vacío", async () => {
  const { bot, data, store } = setup();
  data.splice(0, 4);
  await bot().respond("empty-named", "Hola");
  await bot().respond("empty-named", "1");
  await bot().respond("empty-named", "Informática");
  await bot().respond("empty-named", "Almacenamiento");
  const result = await bot().respond("empty-named", "SSD");
  assertStringIncludes(
    result.respuestaBot,
    "No hay productos disponibles en SSD",
  );
  assertStringIncludes(result.respuestaBot, "Escoge otra subclase");
  assertEquals((await store.get("empty-named"))?.flow, "SUBCLASSES");
  assertEquals((await store.get("empty-named"))?.currentCategoryId, "2");
});

Deno.test("otras formas de selección y de regreso usan el mismo producto y el mismo menú", async () => {
  for (const message of ["la segunda opción", "producto 2", "el número 2"]) {
    const { bot, store } = setup();
    await bot().respond(message, "Quiero SSD");
    assertEquals(
      (await bot().respond(message, message)).intent,
      "PRODUCT_DETAIL",
    );
    assertEquals((await store.get(message))?.selectedProduct?.id, 12);
    assertEquals(
      (await bot().respond(message, "Ir a menú")).intent,
      "GREETING",
    );
  }
});
