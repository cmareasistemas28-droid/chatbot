import { assert, assertEquals } from "jsr:@std/assert@1";
import { EcommerceApi } from "../api/ecommerce-api.ts";
import { ChatbotService } from "../conversation/chatbot-service.ts";
import { InMemoryContextStore } from "../conversation/context-store.ts";
import { createMetaSignature } from "./meta-webhook.ts";
import { handleWhatsAppPost } from "./whatsapp-handler.ts";
import { InMemoryWhatsAppEventStore } from "./whatsapp-event-store.ts";
import type { WhatsAppInteractive } from "./interactive-menu.ts";

Deno.test("NLU firmado conserva textos, listas antiguas, botones, deduplicación y firma de Meta", async () => {
  const products = Array.from(
    { length: 8 },
    (_, index) => ({
      id_producto: index + 1,
      nombre: `SSD familia ${index + 1} 1TB`,
      precio_final: 100,
      stock_libre: 2,
    }),
  );
  products.push({
    id_producto: 515,
    nombre: "Medidor compacto 515",
    precio_final: 200,
    stock_libre: 2,
  });
  const requests: string[] = [];
  const api = new EcommerceApi(
    "https://api.test/api/v1/",
    1000,
    async (input) => {
      requests.push(String(input));
      const path = new URL(String(input)).pathname;
      if (path === "/api/v1/productos") {
        return Response.json({
          data: products.map((product) => ({
            ...product,
            sku: "META-999",
            descripcion: "PALABRASECRETA",
          })),
        });
      }
      const selected = products.find((product) =>
        path === `/api/v1/productos/${product.id_producto}`
      );
      assert(selected);
      return Response.json({ data: selected });
    },
  );
  const contexts = new InMemoryContextStore();
  const sent: WhatsAppInteractive[] = [];
  const jobs: Promise<unknown>[] = [];
  const secret = "nlu-webhook-test";
  const dependencies = {
    appSecret: secret,
    eventStore: new InMemoryWhatsAppEventStore(),
    chatbot: new ChatbotService(api, contexts),
    sender: {
      sendText: async () => {
        throw new Error("Este flujo debe conservar los menús interactivos");
      },
      sendInteractive: async (_to: string, message: WhatsAppInteractive) => {
        sent.push(message);
      },
    },
    waitUntil: (job: Promise<unknown>) => {
      jobs.push(job);
    },
  };
  const payload = (message: Record<string, unknown>) =>
    JSON.stringify({
      object: "whatsapp_business_account",
      entry: [{
        changes: [{
          field: "messages",
          value: { messages: [{ from: "51999999999", ...message }] },
        }],
      }],
    });
  async function deliver(message: Record<string, unknown>) {
    const body = payload(message);
    const response = await handleWhatsAppPost(
      body,
      await createMetaSignature(body, secret),
      dependencies,
    );
    assertEquals(response.status, 200);
    await Promise.all(jobs);
    return response.json();
  }
  for (
    const [id, body] of [["hello", "Hola"], ["orders", "2"], [
      "order-code",
      "PED-000125",
    ]]
  ) {
    await deliver({ id, type: "text", text: { body } });
  }
  assertEquals(
    (await contexts.get("whatsapp:51999999999"))?.flow,
    "ORDER_DETAIL",
  );
  await deliver({
    id: "search",
    type: "text",
    text: { body: "tienes ssd" },
  });
  assertEquals(sent.at(-1)?.type, "button");
  assert(sent.at(-1)?.body.text.includes("1. SSD familia 1"));
  assertEquals((await contexts.get("whatsapp:51999999999"))?.flow, "PRODUCTS");
  const beforeTypo = sent.length;
  await deliver({
    id: "search-typo",
    type: "text",
    text: {
      body:
        "tines ssd para mejorar mi computadora porque actualmente trabaja muy lenta y quisiera conocer las alternativas que ofrecen",
    },
  });
  assertEquals(sent.length, beforeTypo + 1);
  assert(sent.at(-1)?.body.text.includes("1. SSD familia 1"));
  await deliver({
    id: "more",
    type: "interactive",
    interactive: {
      type: "list_reply",
      list_reply: { id: "cibermax:menu:M", title: "Ver más productos" },
    },
  });
  assertEquals((await contexts.get("whatsapp:51999999999"))?.listingOffset, 4);
  await deliver({ id: "second", type: "text", text: { body: "El segundo" } });
  assertEquals(
    (await contexts.get("whatsapp:51999999999"))?.selectedProduct?.id,
    6,
  );
  const detail = sent.at(-1);
  assert(detail?.type === "list");
  const menu = detail.action.sections.flatMap((section) => section.rows).find((
    row,
  ) => row.id === "cibermax:menu:N");
  assert(menu);
  const back = {
    id: "back",
    type: "interactive",
    interactive: { type: "list_reply", list_reply: menu },
  };
  assertEquals(
    (await handleWhatsAppPost(payload(back), "sha256=invalid", dependencies))
      .status,
    401,
  );
  assertEquals(
    (await contexts.get("whatsapp:51999999999"))?.flow,
    "PRODUCT_DETAIL",
  );
  await deliver(back);
  assertEquals((await contexts.get("whatsapp:51999999999"))?.flow, "MAIN_MENU");
  assertEquals(
    (await contexts.get("whatsapp:51999999999"))?.catalogSearch,
    undefined,
  );
  assertEquals((await deliver(back)).duplicates, 1);
  const beforeModel = sent.length;
  await deliver({ id: "numeric-model", type: "text", text: { body: "515" } });
  assertEquals(
    (await contexts.get("whatsapp:51999999999"))?.selectedProduct?.id,
    515,
  );
  assert(
    sent.slice(beforeModel).some((message) =>
      message.body.text.includes("Medidor compacto 515")
    ),
  );
  await deliver({
    id: "metadata-only",
    type: "text",
    text: { body: "busco PALABRASECRETA" },
  });
  assert(sent.at(-1)?.body.text.includes("No encontré productos"));
  assertEquals(requests, [
    "https://api.test/api/v1/productos?por_pagina=100",
    "https://api.test/api/v1/productos/6",
    "https://api.test/api/v1/productos/515",
  ]);
});
