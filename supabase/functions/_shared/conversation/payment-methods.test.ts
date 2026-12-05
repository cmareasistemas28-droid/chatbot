import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { EcommerceApi } from "../api/ecommerce-api.ts";
import type { ConversationContext } from "../types.ts";
import { ChatbotService } from "./chatbot-service.ts";
import { InMemoryContextStore, newContext } from "./context-store.ts";

const product = { id: 10, name: "Impresora", price: 950, stock: 3 };
function setup() {
  const store = new InMemoryContextStore();
  const api = new EcommerceApi("https://api.test", 1000, () => {
    throw new Error("Consultar medios de pago no consulta Laravel");
  });
  return { store, bot: () => new ChatbotService(api, store) };
}

Deno.test("los medios de pago reutilizan cuentas existentes sin iniciar una compra ni inventar otros métodos", async () => {
  const { bot, store } = setup();
  for (
    const query of [
      "como puedo pagar",
      "tienen yape",
      "aceptan tarjeta de credito",
      "que metdos de pago tienen",
    ]
  ) {
    const result = await bot().respond(query, query);
    assertEquals(result.intent, "PAYMENT_METHODS");
    for (
      const line of [
        "💳 *Medios de pago disponibles:*",
        "📱 *Yape y Plin:* 99999999",
        "👤 *Titular banco:* Ciber Max",
        "🏦 *BCP:* 123423423412",
        "🏦 *Interbank:* 123234231",
      ]
    ) {
      assertStringIncludes(result.respuestaBot, line);
    }
    assert(!result.respuestaBot.includes("envía la captura"));
    assert(!result.respuestaBot.includes("tarjeta de credito"));
    assertEquals((await store.get(query))?.flow, "MAIN_MENU");
    assertEquals((await store.get(query))?.payment, undefined);
  }
});

Deno.test("preguntar medios de pago conserva el estado, selección, dirección y comprobante en cualquier flujo", async () => {
  const { bot, store } = setup();
  const flows: NonNullable<ConversationContext["flow"]>[] = [
    "MAIN_MENU",
    "CATEGORIES",
    "CLASSES",
    "SUBCLASSES",
    "PRODUCTS",
    "PRODUCT_DETAIL",
    "DELIVERY_METHOD",
    "DELIVERY_ADDRESS",
    "DELIVERY_PAYMENT",
    "PICKUP_PAYMENT",
    "RECEIPT_TYPE",
    "INVOICE_DETAILS",
    "RECEIPT_COMPLETE",
    "ORDER_SUPPORT",
    "ORDER_DETAIL",
    "ORDER_LIST",
    "ORDER_PROBLEM",
    "ORDER_ADVISOR",
    "CONTACT_ADVISOR",
  ];
  for (const flow of flows) {
    const context: ConversationContext = {
      ...newContext(flow),
      flow,
      lastProducts: [product],
      selectedProduct: product,
      listingOffset: 0,
      currentCategoryId: "7",
      currentCategoryName: "Impresión",
      deliveryMethod: "delivery",
      delivery: {
        address: "Dirección de entrega",
        productTotal: 950,
        shippingCost: 6,
        total: 956,
      },
      payment: {
        imageId: "proof",
        document: "12345678",
        documentType: "DNI",
        status: "pending_verification",
        receiptType: "factura",
        receiptStatus: "pending_issuance",
      },
    };
    const expected = structuredClone(context);
    await store.save(context);
    const response = await bot().respond(flow, "aceptan plin");
    assertEquals(response.intent, "PAYMENT_METHODS", flow);
    const saved = (await store.get(flow))!;
    expected.lastIntent = "PAYMENT_METHODS";
    expected.updatedAt = saved.updatedAt;
    assertEquals(saved, expected);
  }
});

Deno.test("después de consultar cómo pagar continúan dirección y boleta con DNI sin aprobar el pago", async () => {
  const { bot, store } = setup();
  await store.save({
    ...newContext("address"),
    flow: "DELIVERY_ADDRESS",
    selectedProduct: product,
    lastProducts: [product],
    deliveryMethod: "delivery",
  });
  await bot().respond("address", "como puedo pagar");
  assertEquals((await store.get("address"))?.delivery, undefined);
  assertEquals(
    (await bot().respond("address", "Junín / Huancayo / Dirección de entrega"))
      .intent,
    "DELIVERY_PAYMENT",
  );
  assertEquals((await store.get("address"))?.delivery?.total, 956);
  await bot().respond("address", "metodos de pago");
  const receipt = await bot().respond(
    "address",
    "como puedo pagar DNI 12345678",
    { id: "new-proof" },
  );
  assertEquals(receipt.intent, "RECEIPT_TYPE");
  assertEquals((await store.get("address"))?.payment?.imageId, "new-proof");
  assertEquals(
    (await store.get("address"))?.payment?.status,
    "pending_verification",
  );
  await bot().respond("address", "2");
  await bot().respond("address", "medios de pago");
  assertEquals((await store.get("address"))?.flow, "RECEIPT_TYPE");
  assertEquals((await store.get("address"))?.payment?.receiptType, undefined);
  assertEquals(
    (await bot().respond("address", "1")).intent,
    "RECEIPT_COMPLETE",
  );
});
