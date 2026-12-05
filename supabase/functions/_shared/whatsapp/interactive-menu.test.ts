import { assert } from "jsr:@std/assert@1/assert";
import { assertEquals } from "jsr:@std/assert@1/equals";
import { EcommerceApi } from "../api/ecommerce-api.ts";
import { ChatbotService } from "../conversation/chatbot-service.ts";
import { InMemoryContextStore } from "../conversation/context-store.ts";
import {
  createInteractiveMenu,
  interactiveCommand,
} from "./interactive-menu.ts";

async function productResponse(description = "Características del producto") {
  const contexts = new InMemoryContextStore();
  const product = {
    id: 40,
    name: "Impresora",
    price: 850,
    stock: 5,
    description,
  };
  await contexts.save({
    conversationId: "interactive-detail",
    flow: "PRODUCT_DETAIL",
    selectedProduct: product,
    lastProducts: [product],
    listingOffset: 0,
    updatedAt: new Date().toISOString(),
  });
  const api = new EcommerceApi("https://api.test", 1000, () => {
    throw new Error("No debe consultar Laravel");
  });
  return new ChatbotService(api, contexts).respond("interactive-detail", "99");
}

Deno.test("menú principal muestra texto original completo y tres botones directos sin Ver opciones", async () => {
  const result = await new ChatbotService(
    new EcommerceApi("https://api.test"),
    new InMemoryContextStore(),
  ).respond("hello", "Hola");
  const menu = createInteractiveMenu(result.intent, result.respuestaBot);
  assert(menu?.interactive.type === "button");
  assertEquals(menu.precedingText, undefined);
  const buttons = menu.interactive.action.buttons;
  assertEquals(
    buttons.map((button) => interactiveCommand(button.reply.id)),
    ["1", "2", "3"],
  );
  assertEquals(buttons.map((button) => button.reply.title), ["🛒 1", "📦 2", "👤 3"]);
  for (
    const label of [
      "Explorar productos y comprar.",
      "Consultar pedido o problema.",
      "Hablar con un asesor.",
    ]
  ) assert(menu.interactive.body.text.includes(label));
  assertEquals(menu.interactive.body.text, result.respuestaBot);
  assert(buttons.every((button) => button.reply.title.length <= 20));
  assert(!JSON.stringify(menu).includes("Ver opciones"));
});

Deno.test("saludo extenso conserva el mensaje completo antes de los tres botones directos", () => {
  const text = `${
    "Bienvenido. ".repeat(100)
  }\n1. Explorar productos y comprar.\n2. Consultar pedido o problema.\n3. Hablar con un asesor.`;
  const menu = createInteractiveMenu("GREETING", text);
  assert(menu?.interactive.type === "button");
  assertEquals(menu.precedingText, text);
  assert(menu.interactive.body.text.length <= 1024);
  assertEquals(
    menu.interactive.action.buttons.map((button) => button.reply.title),
    ["🛒 1", "📦 2", "👤 3"],
  );
});

Deno.test("categorías conserva los nombres y muestra solo el botón Regresar al menú", () => {
  // Más de diez categorías no debe limitarse por las filas de una lista de WhatsApp.
  const categories = Array.from(
    { length: 12 },
    (_, index) => `${index + 1}. Categoría ${index + 1}`,
  ).join("\n");
  const body =
    `📂 Estas son nuestras categorías disponibles:\n\n${categories}\n\n👉 Elige un número.`;
  const menu = createInteractiveMenu(
    "LIST_CATEGORIES",
    body.replace("\n\n👉", "\n\n0. Regresar al menú\n\n👉"),
  );
  assert(menu?.interactive.type === "button");
  assertEquals(menu.interactive.body.text, body);
  assertEquals(menu.interactive.action.buttons, [{
    type: "reply",
    reply: {
      id: "cibermax:menu:0",
      title: "🏠 Regresar al menú",
    },
  }]);
  assertEquals(
    interactiveCommand(menu.interactive.action.buttons[0].reply.id),
    "0",
  );
  assert(!JSON.stringify(menu).includes("Ver opciones"));
});

Deno.test("categorías extensas conservan su texto y el catálogo vacío también ofrece botón de menú", () => {
  const body = `📂 Estas son nuestras categorías disponibles:\n\n1. ${
    "Nombre de categoría ".repeat(70)
  }\n\n👉 Elige un número.`;
  const menu = createInteractiveMenu(
    "LIST_CATEGORIES",
    body.replace("\n\n👉", "\n\n0. Regresar al menú\n\n👉"),
  );
  assert(menu?.interactive.type === "button");
  assertEquals(menu.precedingText, body);
  assert(menu.interactive.body.text.length <= 1024);
  const empty = createInteractiveMenu(
    "LIST_CATEGORIES",
    "En este momento no hay categorías disponibles.\n\nN. Volver al menú principal",
  );
  assert(empty?.interactive.type === "button");
  assertEquals(
    empty.interactive.body.text,
    "En este momento no hay categorías disponibles.",
  );
  assertEquals(
    empty.interactive.action.buttons[0].reply.title,
    "🏠 Ir a menú",
  );
});

Deno.test("clases y subclases mantienen nombres y muestran dos botones de navegación", () => {
  for (const nested of [false, true]) {
    const heading = nested ? "Subclases" : "Clases";
    const back = nested ? "Regresar a clases" : "Regresar a categorías";
    const text =
      `💻 ${heading} de Nombre dinámico:\n\n1. Opción obtenida de Laravel\n\n0. ${back}\n\n👉 Elige una opción.\n\nN. Regresar al menú`;
    const menu = createInteractiveMenu("LIST_SUBCATEGORIES", text);
    assert(menu?.interactive.type === "button");
    assertEquals(
      menu.interactive.action.buttons.map((button) => button.reply),
      [
        {
          id: "cibermax:menu:0",
          title: nested ? "↩️ Regresar a clases" : "↩️ Ir a categorías",
        },
        { id: "cibermax:menu:N", title: "🏠 Regresar al menú" },
      ],
    );
    assert(
      menu.interactive.action.buttons.every((button) =>
        button.reply.title.length <= 20
      ),
    );
    assert(
      menu.interactive.body.text.includes("1. Opción obtenida de Laravel"),
    );
    assert(!menu.interactive.body.text.includes("N. Regresar al menú"));
    assert(!menu.interactive.body.text.includes(`0. ${back}`));
    assert(!JSON.stringify(menu).includes("Ver opciones"));
  }
});

Deno.test("subclases vacías y extensas conservan su aviso y navegación", () => {
  for (
    const list of [
      "En este momento no hay subclases disponibles.",
      `1. ${"Nombre largo ".repeat(100)}`,
    ]
  ) {
    const text =
      `No hay productos disponibles. Escoge otra subclase.\n\n💻 Subclases de Nombre dinámico:\n\n${list}\n\n0. Regresar a clases\n\n👉 Elige una subclase.\n\nN. Regresar al menú`;
    const menu = createInteractiveMenu("LIST_SUBCATEGORIES", text);
    assert(menu?.interactive.type === "button");
    const visibleText = menu.precedingText ?? menu.interactive.body.text;
    assert(visibleText.includes(list));
    assert(visibleText.includes("Escoge otra subclase"));
    assert(menu.interactive.body.text.length <= 1024);
    assertEquals(menu.interactive.action.buttons.length, 2);
  }
});

Deno.test("detalle muestra las seis acciones en una sola lista Más opciones y conserva datos y horario", async () => {
  const result = await productResponse();
  const menu = createInteractiveMenu(result.intent, result.respuestaBot);
  assert(menu?.interactive.type === "list");
  const controls = [menu.interactive, ...(menu.additionalInteractive ?? [])];
  assertEquals(controls.length, 1);
  assertEquals(menu.additionalInteractive, undefined);
  assertEquals(menu.interactive.action.button, "📋 Más opciones");
  assert(!controls.some((control) => ["↩️", "👇"].includes(control.body.text)));
  assert(menu.interactive.body.text.length <= 1024);
  const replies = menu.interactive.action.sections.flatMap((section) =>
    section.rows
  );
  assertEquals(replies.map((reply) => interactiveCommand(reply.id)), [
    "1",
    "2",
    "3",
    "4",
    "5",
    "N",
  ]);
  assertEquals(replies.map((reply) => reply.title), [
    "🛒 Comprar ahora",
    "👤 Comprar con asesor",
    "📋 Lista de productos",
    "↩️ Volver a subclases",
    "🌐 Comprar en la web",
    "🏠 Ir al menú principal",
  ]);
  assert(
    replies.every((reply) => reply.title.length <= 24),
  );
  assert(menu.interactive.body.text.includes("Impresora"));
  assert(menu.interactive.body.text.includes("850.00"));
  assert(menu.interactive.body.text.includes("Características del producto"));
  assert(menu.interactive.body.text.includes("🛍️ *Impresora*"));
  assert(menu.interactive.body.text.includes("💰 *Precio:* S/ 850.00"));
  assert(menu.interactive.body.text.includes("📦 *Stock:* 5 unidades"));
  assert(
    menu.interactive.body.text.includes(
      "👉 Abre *📋 Más opciones* para elegir cómo comprar o continuar.",
    ),
  );
  assert(
    menu.interactive.body.text.includes(
      "👤 *Atención con asesor:* 8 am a 9 pm",
    ),
  );
  assert(!JSON.stringify(menu).includes("Más acciones"));
  assert(!JSON.stringify(menu).includes("¿Te interesa este producto?"));
  assert(!JSON.stringify(menu).includes("Pulsa *Comprar ahora*"));
  assert(!menu.interactive.body.text.includes("¿Qué deseas hacer?"));
});

Deno.test("detalle extenso se conserva completo antes del menú con cuerpo limitado", async () => {
  const description = "Detalle técnico. ".repeat(100);
  const result = await productResponse(description);
  const menu = createInteractiveMenu(result.intent, result.respuestaBot);
  assert(menu);
  assert(menu?.precedingText?.includes(description.trim()));
  assert(menu.interactive.body.text.length <= 1024);
  assert(
    menu.interactive.body.text.includes(
      "👉 Abre *📋 Más opciones* para elegir cómo comprar o continuar.",
    ),
  );
  assert(menu.precedingText);
  assert(!menu.precedingText.includes("Pulsa *Comprar ahora*"));
  assert(menu.interactive.type === "list");
  assertEquals(menu.interactive.action.button, "📋 Más opciones");
  assertEquals(menu.additionalInteractive, undefined);
});

Deno.test("textos con regreso al menú usan botón y menús incompatibles sin esa opción conservan texto", () => {
  for (
    const [intent, body, command] of [
      ["LIST_CATEGORIES", "1. Audio", "0"],
      ["PRODUCT_DETAIL", "Compra en https://example.com/producto", "N"],
    ]
  ) {
    const menu = createInteractiveMenu(
      intent,
      `${body}\n${command}. Volver al menú principal`,
    );
    assert(menu?.interactive.type === "button");
    assertEquals(menu.interactive.body.text, body);
    assertEquals(menu.interactive.action.buttons[0].reply, {
      id: `cibermax:menu:${command}`,
      title: "🏠 Ir a menú",
    });
  }
  assertEquals(
    createInteractiveMenu(
      "PRODUCT_DETAIL",
      "¿Qué deseas hacer?\n1. Comprar\n1. Otra acción",
    ),
    undefined,
  );
  const manyOptions = Array.from(
    { length: 11 },
    (_, index) => `${index + 1}. Opción`,
  ).join("\n");
  assertEquals(
    createInteractiveMenu(
      "PRODUCT_DETAIL",
      `¿Qué deseas hacer?\n${manyOptions}`,
    ),
    undefined,
  );
  assertEquals(
    createInteractiveMenu(
      "PRODUCT_DETAIL",
      `¿Qué deseas hacer?\n1. ${"a".repeat(73)}`,
    ),
    undefined,
  );
});

Deno.test("identificadores interactivos admiten únicamente comandos propios", () => {
  for (
    const id of [
      undefined,
      "1",
      "other:1",
      "cibermax:menu:1extra",
      "cibermax:menu:1000",
      "cibermax:menu:Hola",
    ]
  ) {
    assertEquals(interactiveCommand(id), "");
  }
  assertEquals(interactiveCommand("cibermax:menu:N"), "N");
});
