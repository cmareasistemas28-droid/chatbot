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

const address = "Junín / Huancayo / Chilca / Huancavelica y 9 de Diciembre";
const replies = [
  { id: "cibermax:menu:P", title: "📋 Ver productos" },
  { id: "cibermax:menu:N", title: "🏠 Ir a menú" },
];

Deno.test("dirección y pago de delivery ofrecen dos botones que conservan la navegación firmada", async () => {
  for (const stage of ["address", "payment"]) {
    for (const command of ["P", "N"]) {
      const contexts = new InMemoryContextStore();
      const conversationId = "whatsapp:51999999999";
      const product = {
        id: 40,
        name: "Producto seleccionado",
        price: 950,
        stock: 2,
      };
      await contexts.save({
        conversationId,
        flow: "PRODUCT_DETAIL",
        selectedProduct: product,
        lastProducts: [product],
        listingOffset: 0,
        updatedAt: new Date().toISOString(),
      });
      const chatbot = new ChatbotService(
        new EcommerceApi("https://api.test", 1000, () => {
          throw new Error("Cambiar la presentación no debe consultar Laravel");
        }),
        contexts,
      );
      await chatbot.respond(conversationId, "1");
      let result = await chatbot.respond(conversationId, "2");
      if (stage === "payment") {
        result = await chatbot.respond(conversationId, address);
      }
      const menu = createInteractiveMenu(result.intent, result.respuestaBot);
      assert(menu?.interactive.type === "button");
      assertEquals(
        menu.interactive.action.buttons.map((button) => button.reply),
        replies,
      );
      assertEquals(menu.additionalInteractive, undefined);
      assertEquals(menu.precedingText, undefined);
      assert(!menu.interactive.body.text.includes("P. Volver"));
      assert(!menu.interactive.body.text.includes("N. Volver"));
      if (stage === "address") {
        assert(menu.interactive.body.text.includes("dirección completa"));
        assert(menu.interactive.body.text.includes(address));
      } else {
        for (
          const value of [
            address,
            "🛍️ *Producto:* Producto seleccionado",
            "💵 *Precio del producto (incluye IGV):* S/ 950.00",
            "🛵 *Costo de envío:* S/ 6.00",
            "💰 *Total a pagar (incluye IGV):* 👉 *S/ 956.00* 👈",
            "S/ 950.00",
            "S/ 6.00",
            "S/ 956.00",
            "99999999",
            "123423423412",
            "123234231",
            "⚠️ *Importante:*",
          ]
        ) {
          assert(menu.interactive.body.text.includes(value), value);
        }
        const body = menu.interactive.body.text;
        assert(body.includes("👉 *S/ 956.00* 👈\n\n\n📍"));
        assert(body.indexOf("🛍️ *Producto:*") < body.indexOf("💰 *Total a pagar"));
        assert(body.indexOf("💰 *Total a pagar") < body.indexOf("💳 *PAGUE POR ESTOS MEDIOS:*"));
        assertEquals(
          (await contexts.get(conversationId))?.payment?.status,
          "pending_verification",
        );
      }
      const sent: WhatsAppInteractive[] = [];
      const jobs: Promise<unknown>[] = [];
      const secret = "delivery-navigation-test";
      const dependencies = {
        appSecret: secret,
        chatbot,
        eventStore: new InMemoryWhatsAppEventStore(),
        sender: {
          sendText: async () => {
            throw new Error("Debe conservar los menús nativos");
          },
          sendInteractive: async (
            _to: string,
            message: WhatsAppInteractive,
          ) => {
            sent.push(message);
          },
        },
        waitUntil: (job: Promise<unknown>) => {
          jobs.push(job);
        },
      };
      const choice = menu.interactive.action.buttons.find((button) =>
        button.reply.id.endsWith(`:${command}`)
      );
      assert(choice);
      const body = JSON.stringify({
        object: "whatsapp_business_account",
        entry: [{
          changes: [{
            field: "messages",
            value: {
              messages: [{
                from: "51999999999",
                id: "navigation",
                type: "interactive",
                interactive: {
                  type: "button_reply",
                  button_reply: choice.reply,
                },
              }],
            },
          }],
        }],
      });
      const signature = await createMetaSignature(body, secret);
      assertEquals(
        (await handleWhatsAppPost(body, signature, dependencies)).status,
        200,
      );
      await Promise.all(jobs);
      assertEquals(sent.length, 1);
      const saved = await contexts.get(conversationId);
      assertEquals(saved?.flow, command === "P" ? "PRODUCTS" : "MAIN_MENU");
      if (command === "P") {
        assertEquals(saved?.lastProducts, [product]);
        assertEquals(saved?.listingOffset, 0);
        assert(sent[0].body.text.includes(product.name));
      } else assert(sent[0].body.text.includes("Bienvenido a la tienda (Ciber-Max)"));
      assertEquals(
        (await (await handleWhatsAppPost(body, signature, dependencies)).json())
          .duplicates,
        1,
      );
      assertEquals(sent.length, 1);
    }
  }
});

Deno.test("delivery extenso conserva todos los datos antes de los dos botones", () => {
  for (const intent of ["DELIVERY_ADDRESS", "DELIVERY_PAYMENT"]) {
    const body = "📍 Datos completos de entrega. ".repeat(70).trim();
    const menu = createInteractiveMenu(
      intent,
      `${body}\n\nP. Volver al listado de productos\n\nN. Volver al menú principal`,
    );
    assert(menu?.interactive.type === "button");
    assertEquals(menu.precedingText, body);
    assert(menu.interactive.body.text.length <= 1024);
    assertEquals(
      menu.interactive.action.buttons.map((button) => button.reply),
      replies,
    );
    assertEquals(menu.additionalInteractive, undefined);
  }
});
