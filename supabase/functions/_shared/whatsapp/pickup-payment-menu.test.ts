import { assert } from "jsr:@std/assert@1/assert";
import { assertEquals } from "jsr:@std/assert@1/equals";
import { EcommerceApi } from "../api/ecommerce-api.ts";
import { ChatbotService } from "../conversation/chatbot-service.ts";
import { InMemoryContextStore } from "../conversation/context-store.ts";
import {
  createInteractiveMenu,
  interactiveCommand,
} from "./interactive-menu.ts";

Deno.test("pago en tienda conserva cuentas, usa emojis y permite ir al menú con un botón", async () => {
  const contexts = new InMemoryContextStore();
  const product = {
    id: 40,
    name: "Producto seleccionado",
    price: 850,
    stock: 2,
  };
  await contexts.save({
    conversationId: "pickup-menu",
    flow: "DELIVERY_METHOD",
    selectedProduct: product,
    lastProducts: [product],
    listingOffset: 0,
    updatedAt: new Date().toISOString(),
  });
  const bot = new ChatbotService(
    new EcommerceApi("https://api.test", 1000, () => {
      throw new Error("No debe consultar Laravel");
    }),
    contexts,
  );
  const result = await bot.respond("pickup-menu", "1");
  const menu = createInteractiveMenu(result.intent, result.respuestaBot);
  assert(menu?.interactive.type === "button");
  assertEquals(menu.additionalInteractive, undefined);
  assert(menu.interactive.body.text.length <= 1024);
  for (
    const line of [
      "🛍️ *Producto:* Producto seleccionado",
      "💰 *Total a pagar (incluye IGV):* 👉 *S/ 850.00* 👈",
      "💳 *PAGUE POR ESTOS MEDIOS:*",
      "📱 *Yape y Plin:* 99999999",
      "👤 *Titular banco:* Ciber Max",
      "🏦 *BCP:* 123423423412",
      "🏦 *Interbank:* 123234231",
      "📸 Una vez realizado el pago, envía la captura.",
      "🪪 Escribe tu *DNI o RUC* para continuar.",
      "⚠️ *Importante:* Después de enviar tu captura de pago y tu DNI o RUC, la verificación puede tardar unos minutos.",
    ]
  ) {
    assert(menu.interactive.body.text.includes(line));
  }
  const body = menu.interactive.body.text;
  assert(body.includes("👉 *S/ 850.00* 👈\n\n\n💳"));
  assert(body.indexOf("🛍️ *Producto:*") < body.indexOf("💰 *Total a pagar"));
  assert(body.indexOf("💰 *Total a pagar") < body.indexOf("💳 *PAGUE POR ESTOS MEDIOS:*"));
  assert(!menu.interactive.body.text.includes("N. "));
  assert(!menu.interactive.body.text.includes("Volver al menú principal"));
  assertEquals(menu.interactive.action.buttons.map((button) => button.reply), [
    { id: "cibermax:menu:N", title: "🏠 Ir a menú" },
  ]);
  assertEquals((await contexts.get("pickup-menu"))?.flow, "PICKUP_PAYMENT");
  assertEquals((await contexts.get("pickup-menu"))?.selectedProduct, product);
  assertEquals(
    (await contexts.get("pickup-menu"))?.payment?.status,
    "pending_verification",
  );
  const back = interactiveCommand(menu.interactive.action.buttons[0].reply.id);
  assertEquals((await bot.respond("pickup-menu", back)).intent, "GREETING");
  assertEquals((await contexts.get("pickup-menu"))?.flow, "MAIN_MENU");
});
