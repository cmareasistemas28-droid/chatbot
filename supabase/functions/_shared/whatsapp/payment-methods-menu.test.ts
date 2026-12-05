import { assert, assertEquals } from "jsr:@std/assert@1";
import { EcommerceApi } from "../api/ecommerce-api.ts";
import { ChatbotService } from "../conversation/chatbot-service.ts";
import { InMemoryContextStore } from "../conversation/context-store.ts";
import type { WhatsAppInteractive } from "./interactive-menu.ts";
import { createMetaSignature } from "./meta-webhook.ts";
import { handleWhatsAppPost } from "./whatsapp-handler.ts";
import { InMemoryWhatsAppEventStore } from "./whatsapp-event-store.ts";

Deno.test("WhatsApp responde medios de pago con botón de menú, conserva la selección y valida la firma", async () => {
  const contexts = new InMemoryContextStore();
  const product = { id: 40, name: "Impresora", price: 950, stock: 3 };
  const conversationId = "whatsapp:51999999999";
  await contexts.save({
    conversationId,
    flow: "PRODUCT_DETAIL",
    selectedProduct: product,
    lastProducts: [product],
    listingOffset: 0,
    updatedAt: new Date().toISOString(),
  });
  const sent: WhatsAppInteractive[] = [];
  const jobs: Promise<unknown>[] = [];
  const secret = "payment-methods-test";
  const dependencies = {
    appSecret: secret,
    eventStore: new InMemoryWhatsAppEventStore(),
    chatbot: new ChatbotService(
      new EcommerceApi("https://api.test", 1000, () => {
        throw new Error("Preguntar medios de pago no consulta Laravel");
      }),
      contexts,
    ),
    sender: {
      sendText: () => Promise.reject(new Error("Debe usar el menú nativo")),
      sendInteractive: (_to: string, menu: WhatsAppInteractive) => {
        sent.push(menu);
        return Promise.resolve();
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
    const [index, query] of [
      "como puedo pagar",
      "tienen yape",
      "que metdos de pago aceptan",
    ].entries()
  ) {
    await deliver({
      id: `payment-question-${index}`,
      type: "text",
      text: { body: query },
    });
    assertEquals(sent.length, index + 1);
    const menu = sent.at(-1);
    assert(menu?.type === "button");
    for (
      const value of [
        "Yape y Plin",
        "99999999",
        "Ciber Max",
        "123423423412",
        "123234231",
      ]
    ) assert(menu.body.text.includes(value));
    assert(!menu.body.text.includes("N. Volver al menú principal"));
    assertEquals(menu.action.buttons.map((button) => button.reply), [
      { id: "cibermax:menu:N", title: "🏠 Ir a menú" },
    ]);
    assertEquals((await contexts.get(conversationId))?.flow, "PRODUCT_DETAIL");
    assertEquals(
      (await contexts.get(conversationId))?.selectedProduct,
      product,
    );
  }
  const menu = sent.at(-1)!;
  assert(menu.type === "button");
  const back = {
    id: "back",
    type: "interactive",
    interactive: {
      type: "button_reply",
      button_reply: menu.action.buttons[0].reply,
    },
  };
  assertEquals(
    (await handleWhatsAppPost(payload(back), "sha256=invalid", dependencies))
      .status,
    401,
  );
  assertEquals((await contexts.get(conversationId))?.flow, "PRODUCT_DETAIL");
  await deliver(back);
  assertEquals((await contexts.get(conversationId))?.flow, "MAIN_MENU");
  assert(sent.at(-1)?.body.text.includes("Bienvenido a la tienda (Ciber-Max)"));
  assertEquals((await deliver(back)).duplicates, 1);
  assertEquals(sent.length, 4);
});
