import { assert, assertEquals } from "jsr:@std/assert@1";
import { EcommerceApi } from "../api/ecommerce-api.ts";
import { ChatbotService } from "../conversation/chatbot-service.ts";
import { InMemoryContextStore } from "../conversation/context-store.ts";
import {
  createInteractiveMenu,
  type WhatsAppInteractive,
} from "./interactive-menu.ts";
import { createMetaSignature } from "./meta-webhook.ts";
import { handleWhatsAppPost } from "./whatsapp-handler.ts";
import { InMemoryWhatsAppEventStore } from "./whatsapp-event-store.ts";

const noResults =
  "No encontré productos con un nombre suficientemente parecido. Escribe otra palabra o una parte del nombre del producto, o escribe «ver categorías» para regresar al catálogo.";

Deno.test("búsqueda sin coincidencias conserva el aviso y ofrece un único botón Ir al menú principal", () => {
  for (const label of ["Volver", "Ir"]) {
    const menu = createInteractiveMenu(
      "SEARCH_PRODUCT",
      `${noResults}\n\nN. ${label} al menú principal`,
    );
    assert(menu?.interactive.type === "button");
    assertEquals(menu.interactive.body.text, noResults);
    assertEquals(
      menu.interactive.action.buttons.map((button) => button.reply),
      [
        { id: "cibermax:menu:N", title: "🏠 Ir a menú" },
      ],
    );
    assertEquals(menu.precedingText, undefined);
    assertEquals(menu.additionalInteractive, undefined);
  }
});

Deno.test("aviso de búsqueda extenso conserva el texto y el botón sin usar instrucciones de pago", () => {
  const text = "🔎 Resultado de búsqueda. ".repeat(60).trim();
  const menu = createInteractiveMenu(
    "SEARCH_PRODUCT",
    `${text}\n\nN. Volver al menú principal`,
  );
  assert(menu?.interactive.type === "button");
  assertEquals(menu.precedingText, text);
  assertEquals(
    menu.interactive.body.text,
    "🔎 Prueba otra búsqueda o regresa al menú principal.",
  );
  assertEquals(menu.interactive.action.buttons.length, 1);
});

Deno.test("tiene ssd sin resultados envía botón nativo y pulsarlo vuelve al menú con firma válida", async () => {
  const contexts = new InMemoryContextStore();
  const sent: WhatsAppInteractive[] = [];
  const jobs: Promise<unknown>[] = [];
  const requests: string[] = [];
  const secret = "search-menu-test";
  const dependencies = {
    appSecret: secret,
    eventStore: new InMemoryWhatsAppEventStore(),
    chatbot: new ChatbotService(
      new EcommerceApi("https://api.test/api/v1/", 1000, async (input) => {
        requests.push(String(input));
        return Response.json({ data: [] });
      }),
      contexts,
    ),
    sender: {
      sendText: async () => {
        throw new Error("Esta respuesta debe usar un botón nativo");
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
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [{
        changes: [{
          field: "messages",
          value: { messages: [{ from: "51999999999", ...message }] },
        }],
      }],
    });
    const response = await handleWhatsAppPost(
      body,
      await createMetaSignature(body, secret),
      dependencies,
    );
    assertEquals(response.status, 200);
    await Promise.all(jobs);
    return response.json();
  }
  await deliver({ id: "hello", type: "text", text: { body: "Hola" } });
  await deliver({
    id: "empty-search",
    type: "text",
    text: { body: "tiene ssd" },
  });
  assertEquals(sent.length, 2);
  const menu = sent[1];
  assert(menu.type === "button");
  assertEquals(menu.body.text, noResults);
  assertEquals(menu.action.buttons[0].reply.title, "🏠 Ir a menú");
  const back = {
    id: "back",
    type: "interactive",
    interactive: {
      type: "button_reply",
      button_reply: menu.action.buttons[0].reply,
    },
  };
  await deliver(back);
  assertEquals((await contexts.get("whatsapp:51999999999"))?.flow, "MAIN_MENU");
  assert(sent.at(-1)?.body.text.includes("Bienvenido a la tienda (Ciber-Max)"));
  assertEquals((await deliver(back)).duplicates, 1);
  assertEquals(sent.length, 3);
  assertEquals(requests, ["https://api.test/api/v1/productos?por_pagina=100"]);
});
