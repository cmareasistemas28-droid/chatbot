import { assert } from "jsr:@std/assert@1/assert";
import { assertEquals } from "jsr:@std/assert@1/equals";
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

Deno.test("entrega presenta recojo, delivery y menú como tres botones sin repetir opciones en el texto", () => {
  const text =
    "¡Perfecto! 🙌 Ahora elige cómo deseas recibir tu pedido.\n\n🚚 ¿Qué método de entrega prefieres?\n\n1. 🏬 Recojo en tienda\n2. 🛵 Delivery\n\nN. Volver al menú principal";
  const menu = createInteractiveMenu("DELIVERY_METHOD", text);
  assert(menu?.interactive.type === "button");
  assertEquals(menu.additionalInteractive, undefined);
  assertEquals(
    menu.interactive.body.text,
    "¡Perfecto! 🙌 Ahora elige cómo deseas recibir tu pedido.\n\n🚚 ¿Qué método de entrega prefieres?",
  );
  assertEquals(menu.interactive.action.buttons.map((button) => button.reply), [
    { id: "cibermax:menu:1", title: "🏬 Recojo en tienda" },
    { id: "cibermax:menu:2", title: "🛵 Delivery" },
    { id: "cibermax:menu:N", title: "🏠 Ir a menú" },
  ]);
  assert(menu.interactive.action.buttons.every((button) => button.reply.title.length <= 20));
  assert(!JSON.stringify(menu).includes("Más acciones"));
  assertEquals(
    createInteractiveMenu("DELIVERY_METHOD", "Elige cómo recibir tu pedido"),
    undefined,
  );
});

Deno.test("botones de entrega firmados conservan producto y activan recojo, dirección o menú principal", async () => {
  for (const command of ["1", "2", "N"]) {
    const contexts = new InMemoryContextStore();
    const conversationId = "whatsapp:51999999999";
    const product = {
      id: 40,
      name: "Producto seleccionado",
      price: 850,
      stock: 2,
    };
    await contexts.save({
      conversationId,
      flow: "DELIVERY_METHOD",
      selectedProduct: product,
      lastProducts: [product],
      listingOffset: 0,
      updatedAt: new Date().toISOString(),
    });
    const chatbot = new ChatbotService(
      new EcommerceApi("https://api.test", 1000, () => {
        throw new Error("Elegir entrega no debe consultar Laravel");
      }),
      contexts,
    );
    const sent: WhatsAppInteractive[] = [];
    const texts: string[] = [];
    const jobs: Promise<unknown>[] = [];
    const secret = "delivery-menu-test";
    const dependencies = {
      appSecret: secret,
      chatbot,
      eventStore: new InMemoryWhatsAppEventStore(),
      sender: {
        sendText: async (_to: string, text: string) => {
          texts.push(text);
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
            value: {
              messages: [{ from: "51999999999", ...message }],
            },
          }],
        }],
      });
      const result = await handleWhatsAppPost(
        body,
        await createMetaSignature(body, secret),
        dependencies,
      );
      assertEquals(result.status, 200);
      await Promise.all(jobs);
      return result.json();
    }
    await deliver({ id: "show-delivery", type: "text", text: { body: "99" } });
    assertEquals(sent.length, 1);
    const menu = sent[0];
    assert(menu.type === "button");
    const choice = menu.action.buttons.find((button) =>
      button.reply.id === `cibermax:menu:${command}`
    );
    assert(choice);
    const selected = {
      id: "delivery-choice",
      type: "interactive",
      interactive: { type: "button_reply", button_reply: choice.reply },
    };
    await deliver(selected);
    const state = await contexts.get(conversationId);
    assertEquals(
      state?.flow,
      command === "1"
        ? "PICKUP_PAYMENT"
        : command === "2"
        ? "DELIVERY_ADDRESS"
        : "MAIN_MENU",
    );
    if (command === "N") {
      assertEquals(state?.selectedProduct, undefined);
      assert(sent[1].body.text.includes("Bienvenido a la tienda (Ciber-Max)"));
    } else {
      assertEquals(state?.selectedProduct, product);
      assertEquals(
        state?.deliveryMethod,
        command === "1" ? "pickup" : "delivery",
      );
      if (command === "1") {
        const payment = sent[1];
        assert(payment.type === "button");
        assert(payment.body.text.includes("💳 *PAGUE POR ESTOS MEDIOS:*"));
        assertEquals(
          payment.action.buttons.map((button) => button.reply.title),
          ["🏠 Ir a menú"],
        );
        assertEquals(texts, []);
      } else {
        const addressMenu = sent[1];
        assert(addressMenu.type === "button");
        assert(addressMenu.body.text.includes("dirección completa"));
        assertEquals(addressMenu.action.buttons.map((button) => button.reply.title),
          ["📋 Ver productos", "🏠 Ir a menú"]);
        assertEquals(texts, []);
      }
    }
    assertEquals((await deliver(selected)).duplicates, 1);
  }
});
