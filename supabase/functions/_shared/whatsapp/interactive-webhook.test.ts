import { assert } from "jsr:@std/assert@1/assert";
import { assertEquals } from "jsr:@std/assert@1/equals";
import { EcommerceApi } from "../api/ecommerce-api.ts";
import { ChatbotService } from "../conversation/chatbot-service.ts";
import { InMemoryContextStore } from "../conversation/context-store.ts";
import {
  createMetaSignature,
  extractIncomingTextMessages,
} from "./meta-webhook.ts";
import type { WhatsAppInteractive } from "./interactive-menu.ts";
import { handleWhatsAppPost } from "./whatsapp-handler.ts";
import { InMemoryWhatsAppEventStore } from "./whatsapp-event-store.ts";

Deno.test("clases enviadas a WhatsApp no repiten Regresar a categorías dentro del mensaje", async () => {
  const contexts = new InMemoryContextStore();
  const from = "51999999999";
  const conversationId = `whatsapp:${from}`;
  const category = {
    id: 4,
    name: "Informática",
    subcategories: [
      { id: 10, name: "Redes" },
      { id: 20, name: "Suministro de cómputo" },
      { id: 30, name: "Impresión" },
    ],
  };
  await contexts.save({
    conversationId,
    flow: "CLASSES",
    categoryPath: [category],
    lastCategories: [category],
    currentCategoryId: "4",
    lastProducts: [],
    listingOffset: 0,
    updatedAt: new Date().toISOString(),
  });
  const secret = "classes-presentation-test";
  const body = JSON.stringify(
    payload({ id: "classes-presentation", type: "text", text: { body: "99" } }),
  );
  const sent: WhatsAppInteractive[] = [];
  const jobs: Promise<unknown>[] = [];
  const response = await handleWhatsAppPost(
    body,
    await createMetaSignature(body, secret),
    {
      appSecret: secret,
      eventStore: new InMemoryWhatsAppEventStore(),
      chatbot: new ChatbotService(
        new EcommerceApi("https://api.test", 1000, () => {
          throw new Error("El listado de clases ya está en el contexto");
        }),
        contexts,
      ),
      sender: {
        sendText: async () => {
          throw new Error("Las clases deben usar botones nativos");
        },
        sendInteractive: async (_to, interactive) => {
          sent.push(interactive);
        },
      },
      waitUntil: (job) => {
        jobs.push(job);
      },
    },
  );
  assertEquals(response.status, 200);
  await Promise.all(jobs);
  assertEquals(sent.length, 1);
  const menu = sent[0];
  assert(menu.type === "button");
  assertEquals(
    menu.body.text,
    "💻 Clases de Informática:\n\n1. Redes\n2. Suministro de cómputo\n3. Impresión\n\n👉 Elige una clase.",
  );
  assertEquals(menu.action.buttons.map((button) => button.reply), [
    { id: "cibermax:menu:0", title: "↩️ Ir a categorías" },
    { id: "cibermax:menu:N", title: "🏠 Regresar al menú" },
  ]);
  assertEquals((await contexts.get(conversationId))?.flow, "CLASSES");
});

Deno.test("Hola → 1 envía categorías con botón Regresar al menú y pulsarlo vuelve al inicio", async () => {
  const secret = "category-button-test";
  const contexts = new InMemoryContextStore();
  const requests: string[] = [];
  const chatbot = new ChatbotService(
    new EcommerceApi("https://api.test/api/v1/", 1000, async (input) => {
      requests.push(String(input));
      return Response.json({
        data: [{
          id_categoria: 40,
          nombre: "Categoría recibida de Laravel",
          activo: true,
          hijos: [],
        }],
      });
    }),
    contexts,
  );
  const sent: WhatsAppInteractive[] = [];
  const jobs: Promise<unknown>[] = [];
  const deps = {
    appSecret: secret,
    chatbot,
    eventStore: new InMemoryWhatsAppEventStore(),
    sender: {
      sendText: async () => {
        throw new Error("Debe enviar un mensaje interactivo");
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
    const body = JSON.stringify(payload(message));
    const response = await handleWhatsAppPost(
      body,
      await createMetaSignature(body, secret),
      deps,
    );
    assertEquals(response.status, 200);
    await Promise.all(jobs);
    return response.json();
  }
  await deliver({ id: "cat-hello", type: "text", text: { body: "Hola" } });
  await deliver({ id: "cat-open", type: "text", text: { body: "1" } });
  assertEquals(requests, [
    "https://api.test/api/v1/categorias?arbol=1&por_pagina=100",
  ]);
  const menu = sent[1];
  assert(menu.type === "button");
  assert(menu.body.text.includes("1. Categoría recibida de Laravel"));
  assert(!menu.body.text.includes("0. Regresar"));
  assertEquals(menu.action.buttons.length, 1);
  assertEquals(menu.action.buttons[0].reply.title, "🏠 Regresar al menú");
  assertEquals(
    (await contexts.get("whatsapp:51999999999"))?.flow,
    "CATEGORIES",
  );
  assertEquals(
    (await contexts.get("whatsapp:51999999999"))?.lastCategories?.[0].id,
    40,
  );
  const back = {
    id: "cat-back",
    type: "interactive",
    interactive: {
      type: "button_reply",
      button_reply: menu.action.buttons[0].reply,
    },
  };
  await deliver(back);
  assertEquals((await contexts.get("whatsapp:51999999999"))?.flow, "MAIN_MENU");
  assert(sent[2].body.text.includes("Bienvenido a la tienda (Ciber-Max)"));
  assertEquals(requests.length, 1);
  assertEquals((await deliver(back)).duplicates, 1);
});

function payload(message: Record<string, unknown>) {
  return {
    object: "whatsapp_business_account",
    entry: [{
      changes: [{
        field: "messages",
        value: {
          messages: [{ from: "51999999999", ...message }],
        },
      }],
    }],
  };
}

Deno.test("extrae respuestas oficiales por id y conserva comandos de texto", () => {
  for (const type of ["button_reply", "list_reply"]) {
    const messages = extractIncomingTextMessages(
      payload({
        id: type,
        type: "interactive",
        interactive: {
          type,
          [type]: {
            id: "cibermax:menu:1",
            title: "Título distinto al comando",
          },
        },
      }),
    );
    assertEquals(messages[0].text, "1");
  }
  assertEquals(
    extractIncomingTextMessages(
      payload({
        id: "bad",
        type: "interactive",
        interactive: {
          type: "button_reply",
          button_reply: { id: "external:1", title: "1" },
        },
      }),
    ),
    [],
  );
  assertEquals(
    extractIncomingTextMessages(
      payload({ id: "text", type: "text", text: { body: "1" } }),
    )[0].text,
    "1",
  );
});

Deno.test("webhook firmado envía menú nativo, deduplica y comprar mantiene el estado existente", async () => {
  const secret = "interactive-test-secret";
  const contexts = new InMemoryContextStore();
  const conversationId = "whatsapp:51999999999";
  const chatbot = new ChatbotService(
    new EcommerceApi("https://api.test", 1000, () => {
      throw new Error("La presentación no debe consultar Laravel");
    }),
    contexts,
  );
  const sent: WhatsAppInteractive[] = [];
  const texts: string[] = [];
  const jobs: Promise<unknown>[] = [];
  const dependencies = {
    appSecret: secret,
    chatbot,
    eventStore: new InMemoryWhatsAppEventStore(),
    sender: {
      sendText: async (_to: string, text: string) => {
        texts.push(text);
      },
      sendInteractive: async (_to: string, menu: WhatsAppInteractive) => {
        sent.push(menu);
      },
    },
    waitUntil: (job: Promise<unknown>) => {
      jobs.push(job);
    },
  };
  async function deliver(message: Record<string, unknown>) {
    const body = JSON.stringify(payload(message));
    const result = await handleWhatsAppPost(
      body,
      await createMetaSignature(body, secret),
      dependencies,
    );
    assertEquals(result.status, 200);
    await Promise.all(jobs);
    return result.json();
  }
  await deliver({ id: "hello", type: "text", text: { body: "Hola" } });
  const mainMenu = sent[0];
  assert(mainMenu.type === "button");
  assertEquals(mainMenu.action.buttons.map((button) => button.reply.title), [
    "🛒 1",
    "📦 2",
    "👤 3",
  ]);
  for (
    const label of [
      "Explorar productos y comprar.",
      "Consultar pedido o problema.",
      "Hablar con un asesor.",
    ]
  ) assert(mainMenu.body.text.includes(label));
  assertEquals(texts, []);
  assertEquals((await contexts.get(conversationId))?.flow, "MAIN_MENU");

  const product = {
    id: 40,
    name: "Impresora",
    price: 850,
    stock: 5,
    description: "Ficha técnica. ".repeat(100),
  };
  await contexts.save({
    conversationId,
    flow: "PRODUCT_DETAIL",
    selectedProduct: product,
    lastProducts: [product],
    listingOffset: 0,
    updatedAt: new Date().toISOString(),
  });
  await deliver({ id: "detail", type: "text", text: { body: "99" } });
  const menu = sent[1];
  assert(menu.type === "list");
  assertEquals(sent.length, 2);
  assertEquals(menu.action.button, "📋 Más opciones");
  assertEquals(menu.action.sections[0].rows.length, 6);
  assert(!JSON.stringify(sent).includes("Más acciones"));
  assert(texts[0].includes(product.description.trim()));
  const buy = {
    id: "buy",
    type: "interactive",
    interactive: {
      type: "list_reply",
      list_reply: {
        id: menu.action.sections[0].rows[0].id,
        title: menu.action.sections[0].rows[0].title,
      },
    },
  };
  const invalid = JSON.stringify(payload(buy));
  assertEquals(
    (await handleWhatsAppPost(invalid, "sha256=invalid", dependencies)).status,
    401,
  );
  assertEquals((await contexts.get(conversationId))?.flow, "PRODUCT_DETAIL");
  await deliver(buy);
  assertEquals((await contexts.get(conversationId))?.flow, "DELIVERY_METHOD");
  assertEquals((await contexts.get(conversationId))?.selectedProduct, product);
  const delivery = sent.at(-1);
  assert(delivery?.type === "button");
  assertEquals(delivery.action.buttons.map((button) => button.reply.title), [
    "🏬 Recojo en tienda",
    "🛵 Delivery",
    "🏠 Ir a menú",
  ]);
  assertEquals(texts.length, 1);
  assertEquals((await deliver(buy)).duplicates, 1);
});
