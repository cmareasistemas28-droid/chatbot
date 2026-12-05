import { assert } from "jsr:@std/assert@1/assert";
import { assertEquals } from "jsr:@std/assert@1/equals";
import { EcommerceApi } from "../api/ecommerce-api.ts";
import { ChatbotService } from "../conversation/chatbot-service.ts";
import { InMemoryContextStore } from "../conversation/context-store.ts";
import {
  createInteractiveMenu,
  interactiveCommand,
  type WhatsAppInteractive,
} from "./interactive-menu.ts";
import { createMetaSignature } from "./meta-webhook.ts";
import { handleWhatsAppPost } from "./whatsapp-handler.ts";
import { InMemoryWhatsAppEventStore } from "./whatsapp-event-store.ts";

const leaf = { id: 30, name: "Subclase", subcategories: [] };
const parent = { id: 20, name: "Clase", subcategories: [leaf] };
const root = { id: 10, name: "Categoría", subcategories: [parent] };
const products = Array.from(
  { length: 20 },
  (_, index) => ({
    id: 100 + index,
    name: `Producto ${index + 1}`,
    price: 50,
    stock: 3,
  }),
);
const commands = ["M", "N", "0"];
const titles = [
  "➕ Ver más productos",
  "🏠 Ir a menú",
  "↩️ Ver subclases",
];

async function seed(store: InMemoryContextStore, conversationId: string) {
  await store.save({
    conversationId,
    flow: "PRODUCTS",
    categoryPath: [root, parent, leaf],
    currentCategoryId: "30",
    currentCategoryName: "Subclase",
    lastCategories: [root],
    lastProducts: products,
    listingOffset: 0,
    updatedAt: new Date().toISOString(),
  });
}

function menuButtons(messages: WhatsAppInteractive[]) {
  assertEquals(messages.length, 1);
  return messages.flatMap((message) => {
    assert(message.type === "button");
    assert(message.body.text.trim().length > 0);
    assert(!message.body.text.includes("🧭 Navegación"));
    assert(message.body.text.length <= 1024);
    assert(!JSON.stringify(message).includes("Más acciones"));
    assert(!JSON.stringify(message).includes("Elegir acción"));
    assert(!JSON.stringify(message).includes("Volver a clases"));
    assertEquals(message.action.buttons.length, 3);
    return message.action.buttons.map((button) => button.reply);
  });
}

Deno.test("listado real conserva cuatro productos y muestra solo tres botones sin duplicar texto", async () => {
  const store = new InMemoryContextStore();
  await seed(store, "product-menu");
  const bot = new ChatbotService(
    new EcommerceApi("https://api.test", 1000, () => {
      throw new Error("No debe consultar Laravel al paginar");
    }),
    store,
  );
  const result = await bot.respond("product-menu", "99");
  const menu = createInteractiveMenu(result.intent, result.respuestaBot);
  assert(menu);
  const controls = [menu.interactive, ...(menu.additionalInteractive ?? [])];
  assertEquals(controls.length, 1);
  assert(!controls.some((control) => ["↩️", "👇"].includes(control.body.text)));
  const replies = menuButtons(controls);
  assertEquals(replies.map((reply) => interactiveCommand(reply.id)), commands);
  assertEquals(replies.map((reply) => reply.title), titles);
  assert(replies.every((reply) => reply.title.length <= 20));
  assertEquals(
    (controls[0].body.text.match(/^\d+\. Producto /gm) ?? []).length,
    4,
  );
  assert(controls[0].body.text.includes("S/ 50.00"));
  assert(controls[0].body.text.includes("Stock: 3 unidades"));
  assert(controls[0].body.text.includes("1. Producto 1\n💰 Precio: S/ 50.00\n📦 Stock: 3 unidades"));
  const visibleText = controls.map((control) => control.body.text).join("\n");
  assertEquals((visibleText.match(/¿Te interesa alguno\?/g) ?? []).length, 1);
  assert(
    controls[0].body.text.endsWith(
      "¿Te interesa alguno? Escribe el número del producto para ver sus características y comprarlo.",
    ),
  );
  for (const message of controls) {
    assert(!titles.some((title) => message.body.text.includes(title)));
  }
  assert(!JSON.stringify(menu).includes("Ver opciones"));

  // El último intento conserva la última página y los mismos controles.
  for (let page = 0; page < 4; page++) await bot.respond("product-menu", "M");
  const last = await bot.respond("product-menu", "M");
  const lastMenu = createInteractiveMenu(last.intent, last.respuestaBot);
  assert(lastMenu);
  assert(lastMenu.interactive.body.text.includes("No hay más productos"));
  assertEquals((await store.get("product-menu"))?.listingOffset, 16);
  assertEquals(
    menuButtons([
      lastMenu.interactive,
      ...(lastMenu.additionalInteractive ?? []),
    ])
      .map((reply) => reply.title),
    titles,
  );
});

Deno.test("listados extensos conservan datos completos antes de los controles limitados a 1024 caracteres", () => {
  const body = `🛒 Estos son nuestros productos disponibles:\n\n1. ${
    "Nombre largo ".repeat(100)
  }\nStock: 3 unidades\n\n¿Te interesa alguno? Escribe el número del producto para ver sus características y comprarlo.`;
  const footer = commands.map((command, index) =>
    `${command}. ${["Ver más productos", "Ir al menú principal", "Volver a subclases"][index]}`
  ).join("\n\n");
  const menu = createInteractiveMenu("LIST_PRODUCTS", `${body}\n\n${footer}`);
  assert(menu);
  assertEquals(menu.precedingText, body);
  assert(!menu.interactive.body.text.includes("¿Te interesa alguno?"));
  assertEquals(menu.additionalInteractive, undefined);
  assertEquals(
    menuButtons([menu.interactive, ...(menu.additionalInteractive ?? [])])
      .length,
    3,
  );
});

Deno.test("los tres botones firmados paginan y regresan al nivel correcto conservando el contexto", async () => {
  for (const command of commands) {
    const contexts = new InMemoryContextStore();
    const from = "51999999999";
    const conversationId = `whatsapp:${from}`;
    await seed(contexts, conversationId);
    const chatbot = new ChatbotService(
      new EcommerceApi("https://api.test", 1000, () => {
        throw new Error("Las acciones de navegación usan el contexto guardado");
      }),
      contexts,
    );
    const sent: WhatsAppInteractive[] = [];
    const jobs: Promise<unknown>[] = [];
    const secret = "product-menu-test-secret";
    const deps = {
      appSecret: secret,
      chatbot,
      eventStore: new InMemoryWhatsAppEventStore(),
      sender: {
        sendText: async () => {
          throw new Error("Debe usar controles interactivos");
        },
        sendInteractive: async (
          _to: string,
          interactive: WhatsAppInteractive,
        ) => {
          sent.push(interactive);
        },
      },
      waitUntil: (job: Promise<unknown>) => {
        jobs.push(job);
      },
    };
    async function deliver(message: Record<string, unknown>) {
      const body = JSON.stringify({
        object: "whatsapp_business_account",
        entry: [{
          changes: [{
            field: "messages",
            value: { messages: [{ from, ...message }] },
          }],
        }],
      });
      const response = await handleWhatsAppPost(
        body,
        await createMetaSignature(body, secret),
        deps,
      );
      assertEquals(response.status, 200);
      await Promise.all(jobs);
      return response.json();
    }
    await deliver({ id: "listing", type: "text", text: { body: "99" } });
    assertEquals(sent.length, 1);
    const choice = menuButtons(sent).find((reply) =>
      interactiveCommand(reply.id) === command
    );
    assert(choice);
    const selected = {
      id: "selection",
      type: "interactive",
      interactive: { type: "button_reply", button_reply: choice },
    };
    await deliver(selected);
    const state = await contexts.get(conversationId);
    assert(state);
    if (command === "M") {
      assertEquals(state.flow, "PRODUCTS");
      assertEquals(state.listingOffset, 4);
      assertEquals(state.lastProducts.length, 20);
      assertEquals(state.currentCategoryId, "30");
      assert(sent[1].body.text.includes("5. Producto 5"));
      assert(sent[1].body.text.includes("8. Producto 8"));
    } else {
      assertEquals(state.lastProducts, []);
      assertEquals(state.selectedProduct, undefined);
      assertEquals(state.listingOffset, 0);
      assertEquals(
        state.flow,
        command === "N"
          ? "MAIN_MENU"
          : command === "0"
          ? "SUBCLASSES"
          : "CLASSES",
      );
      assertEquals(
        state.categoryPath?.map((category) => category.id),
        command === "N" ? [] : command === "0" ? [10, 20] : [10],
      );
      assertEquals(
        state.currentCategoryId,
        command === "N" ? undefined : command === "0" ? "20" : "10",
      );
      assert(
        sent[1].body.text.includes(
          command === "N"
            ? "Bienvenido a la tienda (Ciber-Max)"
            : command === "0"
            ? "Subclases de Clase"
            : "Clases de Categoría",
        ),
      );
    }
    const count = sent.length;
    assertEquals((await deliver(selected)).duplicates, 1);
    assertEquals(sent.length, count);
  }
});
