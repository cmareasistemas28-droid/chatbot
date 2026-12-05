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

Deno.test("menú de comprobantes largo conserva la información y ofrece solo boleta, factura y menú", () => {
  const body = `📩 ${
    "Datos recibidos. ".repeat(100)
  }\n\n¿Qué tipo de comprobante deseas recibir?`;
  const menu = createInteractiveMenu(
    "RECEIPT_TYPE",
    `${body}\n\n1. Boleta de venta\n2. Factura\n\nN. Ir al menú principal`,
  );
  assert(menu?.interactive.type === "button");
  assertEquals(menu.precedingText, body);
  assert(menu.interactive.body.text.length <= 1024);
  assertEquals(
    menu.interactive.action.buttons.map((button) => button.reply.title),
    ["🧾 Boleta de venta", "🧾 Factura", "🏠 Ir a menú"],
  );
  assertEquals(menu.additionalInteractive, undefined);
});

Deno.test("mensajes extensos conservan información, resumen con dos botones y rastreo solo con menú", () => {
  const body = `📦 ${"Información de esta compra. ".repeat(50)}`.trim();
  for (const { intent, footer, commands } of [
    { intent: "RECEIPT_COMPLETE", footer: "1. Rastreo de este pedido\n\nN. Ir al menú principal", commands: ["1", "N"] },
    { intent: "PURCHASE_TRACKING", footer: "N. Ir al menú principal", commands: ["N"] },
  ]) {
    const menu = createInteractiveMenu(intent, `${body}\n\n${footer}`);
    assert(menu?.interactive.type === "button");
    assertEquals(menu.precedingText, body);
    assert(menu.interactive.body.text.length <= 1024);
    assertEquals(menu.interactive.action.buttons.map((button) => button.reply.id),
      commands.map((command) => `cibermax:menu:${command}`));
    assert(menu.interactive.action.buttons.every((button) => button.reply.title.length <= 20));
    assertEquals(menu.additionalInteractive, undefined);
  }
});

Deno.test("foto y documento ofrecen comprobantes permitidos y el agradecimiento permite rastrear o ir al menú", async () => {
  for (const deliveryMethod of ["pickup", "delivery"] as const) {
    for (
      const [choice, document] of [["1", "12345678"], ["1", "20123456789"], ["2", "20123456789"], [
        "2",
        "12345678",
      ], ["N", "12345678"]]
    ) {
      const contexts = new InMemoryContextStore();
      const conversationId = "whatsapp:51999999999";
      const product = {
        id: 40,
        name: "Impresora elegida",
        price: 100,
        stock: 2,
      };
      await contexts.save({
        conversationId,
        flow: deliveryMethod === "pickup"
          ? "PICKUP_PAYMENT"
          : "DELIVERY_PAYMENT",
        deliveryMethod,
        delivery: deliveryMethod === "delivery" ? {
          address: "Junín / Huancayo / Chilca / Dirección de entrega",
          productTotal: 100, shippingCost: 6, total: 106,
        } : undefined,
        selectedProduct: product,
        lastProducts: [product],
        listingOffset: 0,
        updatedAt: new Date().toISOString(),
      });
      const sent: WhatsAppInteractive[] = [];
      const texts: string[] = [];
      const jobs: Promise<unknown>[] = [];
      const secret = "receipt-menu-test";
      const deps = {
        appSecret: secret,
        eventStore: new InMemoryWhatsAppEventStore(),
        chatbot: new ChatbotService(
          new EcommerceApi("https://api.test", 1000, (input, init) => {
            assertEquals(new URL(String(input)).pathname, "/productos");
            assertEquals(init?.method, "GET");
            return Promise.resolve(Response.json({
              data: [{
                id_producto: product.id,
                nombre: product.name,
                precio_final: product.price,
                stock_libre: product.stock,
              }],
            }));
          }),
          contexts,
        ),
        sender: {
          sendText: async (_to: string, text: string) => {
            texts.push(text);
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
          deps,
        );
        assertEquals(response.status, 200);
        await Promise.all(jobs);
        return response.json();
      }
      await deliver({
        id: "payment",
        type: "image",
        image: { id: "payment-photo", caption: document },
      });
      assertEquals(sent.length, 1);
      const menu = sent[0];
      assert(menu.type === "button");
      assertEquals(menu.action.buttons.map((button) => button.reply.title), [
        "🧾 Boleta de venta",
        ...(document.length === 11 ? ["🧾 Factura"] : []),
        "🏠 Ir a menú",
      ]);
      assert(menu.action.buttons.every((button) => button.reply.title.length <= 20));
      assert(menu.body.text.includes("📩 Recibimos tu captura de pago y tu DNI o RUC.\n✅ Se ha verificado tu pago correctamente."));
      assert(!menu.body.text.includes("Vamos a verificar tu pago"));
      assert(!menu.body.text.includes("Este proceso puede tardar unos minutos"));
      assert(!/^\s*[12N]\./m.test(menu.body.text));
      assertEquals(
        (await contexts.get(conversationId))?.payment?.status,
        "pending_verification",
      );
      const button = menu.action.buttons.find((button) =>
        button.reply.id === `cibermax:menu:${choice}`
      ) ?? (choice === "2" && document.length === 8
        // Un botón de factura de un mensaje antiguo tampoco debe saltar la validación.
        ? { reply: { id: "cibermax:menu:2", title: "🧾 Factura" } }
        : undefined);
      assert(button);
      const selection = {
        id: "receipt-choice",
        type: "interactive",
        interactive: { type: "button_reply", button_reply: button.reply },
      };
      await deliver(selection);
      if (choice === "N") {
        assertEquals((await contexts.get(conversationId))?.flow, "MAIN_MENU");
      } else if (choice === "2" && document.length === 8) {
        assertEquals((await contexts.get(conversationId))?.flow, "RECEIPT_TYPE");
        assertEquals((await contexts.get(conversationId))?.payment?.receiptType, undefined);
        assertEquals((await contexts.get(conversationId))?.payment?.document, document);
        const retry = sent.at(-1);
        assert(retry?.type === "button");
        assert(retry.body.text.includes("Con DNI puedes solicitar únicamente boleta"));
        assertEquals(retry.action.buttons.map((button) => button.reply), [
          { id: "cibermax:menu:1", title: "🧾 Boleta de venta" },
          { id: "cibermax:menu:N", title: "🏠 Ir a menú" },
        ]);
        await deliver({
          id: "dni-boleta",
          type: "interactive",
          interactive: { type: "button_reply", button_reply: retry.action.buttons[0].reply },
        });
        assertEquals((await contexts.get(conversationId))?.flow, "RECEIPT_COMPLETE");
        assertEquals((await contexts.get(conversationId))?.payment?.receiptType, "boleta");
      } else {
        assertEquals(
          (await contexts.get(conversationId))?.flow,
          "RECEIPT_COMPLETE",
        );
        assertEquals(
          (await contexts.get(conversationId))?.payment?.receiptType,
          choice === "1" ? "boleta" : "factura",
        );
        assertEquals(
          (await contexts.get(conversationId))?.payment?.status,
          "pending_verification",
        );
        const summary = sent.at(-1);
        assert(summary?.type === "button");
        assert(summary.body.text.includes("¡Gracias por tu compra"));
        for (
          const url of [
            "https://www.instagram.com/tiendacibermax/",
            "https://www.facebook.com/tiendascibermax",
            "https://www.tiktok.com/@cm.tiendadigital",
          ]
        ) {
          assert(summary.body.text.includes(url));
          assertEquals(summary.body.text.split(url).length - 1, 1);
        }
        assert(!summary.body.text.includes("Instagram: enlace pendiente"));
        assert(!summary.body.text.includes("Facebook: enlace pendiente"));
        assert(
          !summary.body.text.includes(
            "Recibimos tu captura de pago y tus datos",
          ),
        );
        assert(!summary.body.text.includes("Verificaremos tu pago"));
        assert(!summary.body.text.includes("Volver al listado de productos"));
        assert(!summary.body.text.includes("N. "));
        assert(!summary.body.text.includes("1. Rastreo de este pedido"));
        assertEquals(
          summary.action.buttons.map((button) => button.reply),
          [
            { id: "cibermax:menu:1", title: "📦 Rastrear pedido" },
            { id: "cibermax:menu:N", title: "🏠 Ir a menú" },
          ],
        );
        assert(summary.action.buttons.every((button) => button.reply.title.length <= 20));
        assertEquals(
          summary.body.text.includes("TRAER SU DNI"),
          deliveryMethod === "pickup" && choice === "1",
        );
        if (choice === "2") {
          const payment = structuredClone((await contexts.get(conversationId))?.payment);
          await deliver({
            id: "track-purchase",
            type: "interactive",
            interactive: { type: "button_reply", button_reply: summary.action.buttons[0].reply },
          });
          assertEquals((await contexts.get(conversationId))?.flow, "PURCHASE_TRACKING");
          assertEquals((await contexts.get(conversationId))?.payment, payment);
          const tracking = sent.at(-1);
          assert(tracking?.type === "button");
          assert(tracking.body.text.includes("Producto: Impresora elegida"));
          assert(tracking.body.text.includes(`Total: S/ ${deliveryMethod === "delivery" ? "106.00" : "100.00"}`));
          assert(tracking.body.text.includes("━━━━━━━━━━━━━━\n📋 *ESTADO DEL PEDIDO*\n\n⏳ *Pendiente de confirmación de la tienda*\n━━━━━━━━━━━━━━"));
          for (const removed of ["💳 Pago:", "Comprobante solicitado:", "Emisión del comprobante:",
            "📦 Preparación:", "Disponibilidad para recojo:", "Despacho y entrega:", "Ver resumen"]) {
            assert(!tracking.body.text.includes(removed));
          }
          assert(!tracking.body.text.includes("Pedido de ejemplo"));
          assert(!/^\s*[0N]\./m.test(tracking.body.text));
          assertEquals(tracking.action.buttons.map((button) => button.reply), [
            { id: "cibermax:menu:N", title: "🏠 Ir a menú" },
          ]);
          await deliver({
            id: "tracking-main-menu",
            type: "interactive",
            interactive: { type: "button_reply", button_reply: tracking.action.buttons[0].reply },
          });
          assertEquals((await contexts.get(conversationId))?.flow, "MAIN_MENU");
          assert(sent.at(-1)?.body.text.includes("Bienvenido a la tienda (Ciber-Max)"));
        } else if (document.length === 8) {
          await deliver({
            id: "purchase-main-menu",
            type: "interactive",
            interactive: { type: "button_reply", button_reply: summary.action.buttons[1].reply },
          });
          assertEquals((await contexts.get(conversationId))?.flow, "MAIN_MENU");
          assert(sent.at(-1)?.body.text.includes("Bienvenido a la tienda (Ciber-Max)"));
        }
        const countBeforeSearch = sent.length;
        await deliver({
          id: "new-search",
          type: "text",
          text: { body: "tienes impresoras" },
        });
        assertEquals(sent.length, countBeforeSearch + 1);
        const products = sent.at(-1);
        assert(products?.type === "button");
        assert(products.body.text.includes("1. Impresora elegida"));
        assert(!products.body.text.includes("Gracias por tu compra"));
        assertEquals((await contexts.get(conversationId))?.flow, "PRODUCTS");
        assertEquals(
          (await contexts.get(conversationId))?.payment?.receiptType,
          choice === "1" ? "boleta" : "factura",
        );
      }
      const count = sent.length;
      assertEquals((await deliver(selection)).duplicates, 1);
      assertEquals(sent.length, count);
    }
  }
});
