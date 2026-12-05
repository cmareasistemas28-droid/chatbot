import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { EcommerceApi } from "../api/ecommerce-api.ts";
import { ChatbotService } from "./chatbot-service.ts";
import { InMemoryContextStore, SupabaseContextStore } from "./context-store.ts";
import type { ConversationContext } from "../types.ts";
import { ExampleOrderSource } from "../api/orders-api.ts";

Deno.test("Supabase guarda y recupera el flujo de soporte entre instancias", async () => {
  const originalFetch = globalThis.fetch;
  const envNames = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
  const originalEnv = envNames.map((name) => Deno.env.get(name));
  let saved: ConversationContext | undefined;
  const states: Array<string | undefined> = [];
  Deno.env.set("SUPABASE_URL", "https://supabase.test");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-only-key");
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    assertEquals(url.origin, "https://supabase.test");
    assertEquals(url.pathname, "/rest/v1/conversation_context");
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      assertEquals(body.conversation_id, "whatsapp:test");
      assertEquals(body.expires_at.length > 0, true);
      saved = body.state;
      states.push(saved?.flow);
      return new Response(null, { status: 201 });
    }
    return Response.json(saved ? [{ state: saved }] : []);
  };
  try {
    const api = new EcommerceApi("https://api.test", 1000, () => { throw new Error("No debe consultar catálogo"); });
    const makeBot = () => new ChatbotService(api, new SupabaseContextStore(new InMemoryContextStore()));
    await makeBot().respond("whatsapp:test", "Hola");
    await makeBot().respond("whatsapp:test", "2");
    await makeBot().respond("whatsapp:test", "Pedido 123: no llegó");
    assertEquals(states, ["MAIN_MENU", "ORDER_SUPPORT", "ORDER_SUPPORT"]);
    assertEquals(saved?.supportRequest, { kind: "order", status: "awaiting_details" });
    await makeBot().respond("whatsapp:test", "menú");
    await makeBot().respond("whatsapp:test", "3");
    assertEquals(saved?.flow, "CONTACT_ADVISOR");
    assertEquals(saved?.supportRequest?.status, "awaiting_details");
    await makeBot().respond("whatsapp:test", "menú");
    const catalogApi = new EcommerceApi("https://api.test", 1000, async (input) => Response.json({ data:
      String(input).includes("/categorias?")
        ? [{ id_categoria: 13, nombre: "Periféricos", activo: true, hijos: [{ id_categoria: 14, nombre: "Teclados", hijos: [{id_categoria: 15, nombre: "USB", hijos: []}] }] }]
        : [{ id_producto: 9, id_categoria: 15, nombre: "Teclado USB compacto", precio_final: 50, stock_libre: 2, descripcion: "Teclado USB" }] }));
    const catalogBot = () => new ChatbotService(catalogApi, new SupabaseContextStore(new InMemoryContextStore()));
    assertEquals((await catalogBot().respond("whatsapp:test", "1")).intent, "LIST_CATEGORIES");
    assertEquals(saved?.flow, "CATEGORIES");
    assertEquals(saved?.lastCategories?.map(({ id, name }) => ({ id, name })), [{ id: 13, name: "Periféricos" }]);
    assertEquals((await catalogBot().respond("whatsapp:test", "1")).intent, "LIST_SUBCATEGORIES");
    assertEquals(saved?.currentCategoryId, "13");
    assertEquals(saved?.currentCategoryName, "Periféricos");
    assertEquals(saved?.flow, "CLASSES");
    assertEquals(saved?.lastCategories?.[0].subcategories?.[0].id, 14);
    assertEquals((await catalogBot().respond("whatsapp:test", "1")).intent, "LIST_SUBCATEGORIES");
    assertEquals(saved?.flow, "SUBCLASSES");
    assertEquals((await catalogBot().respond("whatsapp:test", "1")).intent, "LIST_PRODUCTS");
    assertEquals(saved?.flow, "PRODUCTS");
    assertEquals(saved?.currentCategoryId, "15");
    assertEquals((await catalogBot().respond("whatsapp:test", "C")).intent, "LIST_SUBCATEGORIES");
    assertEquals(saved?.flow, "CLASSES");
    assertEquals(saved?.categoryPath?.map((category) => category.id), [13]);
    assertEquals(saved?.lastProducts, []);
    assertEquals(saved?.listingOffset, 0);
    assertEquals(saved?.currentCategoryId, "13");
    await catalogBot().respond("whatsapp:test", "1");
    await catalogBot().respond("whatsapp:test", "1");
    assertEquals((await catalogBot().respond("whatsapp:test", "1")).intent, "PRODUCT_DETAIL");
    assertEquals(saved?.flow, "PRODUCT_DETAIL");
    assertEquals(saved?.selectedProduct?.id, 9);
    assertEquals(saved?.selectedProduct?.description, "Teclado USB");
    assertEquals((await catalogBot().respond("whatsapp:test", "0")).intent, "LIST_PRODUCTS");
    await catalogBot().respond("whatsapp:test", "0");
    assertEquals(saved?.flow, "SUBCLASSES");
    await catalogBot().respond("whatsapp:test", "0");
    assertEquals(saved?.flow, "CLASSES");
    assertEquals((await catalogBot().respond("whatsapp:test", "0")).intent, "LIST_CATEGORIES");
    assertEquals(saved?.flow, "CATEGORIES");
    assertEquals(saved?.currentCategoryId, undefined);
    const checkoutStore = new SupabaseContextStore(new InMemoryContextStore());
    await checkoutStore.save({conversationId:"whatsapp:test",flow:"PICKUP_PAYMENT",lastProducts:[],listingOffset:0,updatedAt:new Date().toISOString()});
    assertEquals((await makeBot().respond("whatsapp:test","12345678",{id:"media-test"})).intent,"RECEIPT_TYPE");
    assertEquals(saved?.payment?.imageId,"media-test");
    assertEquals(saved?.payment?.document,"12345678");
    assertEquals((await makeBot().respond("whatsapp:test","1")).intent,"RECEIPT_COMPLETE");
    assertEquals(saved?.payment?.receiptType,"boleta");
    assertEquals(saved?.payment?.status,"pending_verification");
    assertEquals((await makeBot().respond("whatsapp:test","1")).intent,"PURCHASE_TRACKING");
    assertEquals(saved?.flow,"PURCHASE_TRACKING");
    assertEquals(saved?.payment?.receiptType,"boleta");
    assertEquals(saved?.payment?.document,"12345678");
    assertEquals(saved?.orderContext,undefined);
    assertEquals((await makeBot().respond("whatsapp:test","0")).intent,"RECEIPT_COMPLETE");
    assertEquals(saved?.flow,"RECEIPT_COMPLETE");
    await checkoutStore.save({conversationId:"whatsapp:test",flow:"DELIVERY_METHOD",
      selectedProduct:{id:4,name:"Producto",price:100,stock:2},lastProducts:[],listingOffset:0,updatedAt:new Date().toISOString()});
    assertEquals((await makeBot().respond("whatsapp:test","2")).intent,"DELIVERY_ADDRESS");
    assertEquals((await makeBot().respond("whatsapp:test","Junín / Huancayo / Chilca / Huancavelica y 9 de Diciembre")).intent,"DELIVERY_PAYMENT");
    assertEquals(saved?.delivery?.total,106);
    assertEquals(saved?.delivery?.shippingCost,6);
    assertEquals(saved?.deliveryMethod,"delivery");
    assertEquals((await makeBot().respond("whatsapp:test","20123456789",{id:"delivery-capture"})).intent,"RECEIPT_TYPE");
    assertEquals((await makeBot().respond("whatsapp:test","2")).intent,"RECEIPT_COMPLETE");
    assertEquals(saved?.payment?.receiptType,"factura");
    assertEquals(saved?.delivery?.total,106);
    const ordersBot = () => new ChatbotService(api,new SupabaseContextStore(new InMemoryContextStore()),new ExampleOrderSource());
    await ordersBot().respond("whatsapp:test","menú");
    await ordersBot().respond("whatsapp:test","2");
    assertEquals((await ordersBot().respond("whatsapp:test","12345678")).intent,"ORDER_DETAIL");
    assertEquals(saved?.orderContext?.example,true);
    assertEquals(saved?.orderContext?.lookupType,"document");
    assertEquals((await ordersBot().respond("whatsapp:test","3")).intent,"ORDER_LIST");
    assertEquals((await ordersBot().respond("whatsapp:test","2")).intent,"ORDER_DETAIL");
    assertEquals(saved?.orderContext?.selectedId,"example-126");
    await catalogBot().respond("whatsapp:test", "menú principal");
    assertEquals((await catalogBot().respond("whatsapp:test", "Quiero teclado USB")).intent, "LIST_PRODUCTS");
    assertEquals(saved?.catalogSearch?.query, "teclado usb");
    assertEquals(saved?.flow, "PRODUCTS");
    assertEquals((await catalogBot().respond("whatsapp:test", "El primero")).intent, "PRODUCT_DETAIL");
    assertEquals(saved?.selectedProduct?.id, 9);
    assertEquals(saved?.catalogSearch?.query, "teclado usb");
    assertEquals((await catalogBot().respond("whatsapp:test", "Cuánto cuesta")).intent, "CHECK_PRICE");
    const approvedStore = new SupabaseContextStore(new InMemoryContextStore());
    await approvedStore.save({ conversationId: "whatsapp:test", flow: "RECEIPT_TYPE", lastProducts: [], listingOffset: 0,
      payment: { imageId: "photo-manual", document: "12345678", documentType: "DNI", status: "verified", verifiedAt: "2026-11-26T17:00:00Z" },
      updatedAt: new Date().toISOString() });
    assertStringIncludes((await makeBot().respond("whatsapp:test", "99")).respuestaBot, "✅ Se ha verificado tu pago correctamente.");
    assertEquals(saved?.payment?.status, "verified");
  } finally {
    globalThis.fetch = originalFetch;
    envNames.forEach((name, index) => {
      const value = originalEnv[index];
      if (value === undefined) Deno.env.delete(name); else Deno.env.set(name, value);
    });
  }
});
