import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { ChatbotService } from "./chatbot-service.ts";
import { InMemoryContextStore } from "./context-store.ts";
import { EcommerceApi } from "../api/ecommerce-api.ts";

const product = {id:4,name:"Impresora",price:850,stock:2};
async function setup(id: string) {
  const store = new InMemoryContextStore();
  await store.save({conversationId:id,flow:"PICKUP_PAYMENT",selectedProduct:product,lastProducts:[product],listingOffset:0,updatedAt:new Date().toISOString()});
  const api = new EcommerceApi("https://api.test",1000,()=>{throw new Error("No debe emitir comprobantes ni consultar API");});
  return {store,bot:()=>new ChatbotService(api,store)};
}

Deno.test("foto y DNI en cualquier orden solicitan tipo de comprobante y guardan pago pendiente", async()=>{
  for (const order of ["image-first","document-first","caption"]) {
    const {store,bot}=await setup(order);
    if(order==="image-first") {
      assertStringIncludes((await bot().respond(order,"",{id:"media-payment"})).respuestaBot,"tu DNI");
      await bot().respond(order,"DNI 12345678");
    } else if(order==="document-first") {
      assertStringIncludes((await bot().respond(order,"12345678")).respuestaBot,"la foto");
      await bot().respond(order,"",{id:"media-payment"});
    } else await bot().respond(order,"DNI 12345678",{id:"media-payment"});
    const menu=await bot().respond(order,"99");
    assertEquals(menu.intent,"RECEIPT_TYPE");
    assertStringIncludes(menu.respuestaBot,"✅ Se ha verificado tu pago correctamente.");
    assertEquals(menu.respuestaBot.includes("Vamos a verificar tu pago"), false);
    assertStringIncludes(menu.respuestaBot,"1. Boleta de venta");
    assertEquals(menu.respuestaBot.includes("2. Factura"), false);
    assertEquals((await store.get(order))?.payment?.status,"pending_verification");
    assertEquals((await store.get(order))?.payment?.imageId,"media-payment");
    const boleta=await bot().respond(order,"1");
    assertStringIncludes(boleta.respuestaBot,"TRAER SU DNI PARA LA ENTREGA DEL PRODUCTO");
    assertStringIncludes(boleta.respuestaBot,"enlace pendiente de emisión");
    assertStringIncludes(boleta.respuestaBot,"5% de descuento");
    assertStringIncludes(boleta.respuestaBot,"📸 Instagram: https://www.instagram.com/tiendacibermax/");
    assertStringIncludes(boleta.respuestaBot,"📘 Facebook: https://www.facebook.com/tiendascibermax");
    assertStringIncludes(boleta.respuestaBot,"🎵 TikTok: https://www.tiktok.com/@cm.tiendadigital");
    assertStringIncludes(boleta.respuestaBot,"N. Ir al menú principal");
    assertEquals(boleta.respuestaBot.includes("P. Volver al listado de productos"), false);
    assertEquals((await store.get(order))?.payment?.receiptType,"boleta");
    assertEquals((await store.get(order))?.payment?.receiptStatus,"pending_issuance");
    assertEquals((await bot().respond(order,"P")).intent,"LIST_PRODUCTS");
    assertEquals((await bot().respond(order,"N")).intent,"GREETING");
  }
});

Deno.test("no avanza sin captura y documento válidos, no confirma pagos por texto",async()=>{
  const {store,bot}=await setup("invalid");
  await bot().respond("invalid","Pago confirmado DNI 123",{id:"photo"});
  assertEquals((await store.get("invalid"))?.flow,"PICKUP_PAYMENT");
  await bot().respond("invalid","123456789012");
  assertEquals((await store.get("invalid"))?.flow,"PICKUP_PAYMENT");
  assertEquals((await store.get("invalid"))?.payment?.status,"pending_verification");
});

Deno.test("RUC permite boleta o factura y DNI rechaza la opción de factura escrita",async()=>{
  for (const choice of ["1", "2"]) {
    const {store,bot}=await setup("invoice");
    const menu=await bot().respond("invoice","20123456789",{id:"photo"});
    assertStringIncludes(menu.respuestaBot,"1. Boleta de venta\n2. Factura");
    const result=await bot().respond("invoice",choice);
    assertEquals(result.intent,"RECEIPT_COMPLETE");
    assertEquals((await store.get("invoice"))?.payment?.receiptType,choice === "1" ? "boleta" : "factura");
    assertEquals((await store.get("invoice"))?.payment?.documentType,"RUC");
    assertEquals((await store.get("invoice"))?.payment?.status,"pending_verification");
  }
  const {store,bot}=await setup("dni-invoice");
  await bot().respond("dni-invoice","12345678",{id:"photo"});
  const rejected=await bot().respond("dni-invoice","2");
  assertEquals(rejected.intent,"RECEIPT_TYPE");
  assertStringIncludes(rejected.respuestaBot,"Con DNI puedes solicitar únicamente boleta");
  assertEquals(rejected.respuestaBot.includes("2. Factura"),false);
  assertEquals((await store.get("dni-invoice"))?.payment?.receiptType,undefined);
  assertEquals((await bot().respond("dni-invoice","1")).intent,"RECEIPT_COMPLETE");
});

Deno.test("resumen agradece con emojis sin afirmar una verificación que no existe",async()=>{
  const {bot}=await setup("thanks");
  await bot().respond("thanks","12345678",{id:"photo"});
  const result=await bot().respond("thanks","1");
  assertStringIncludes(result.respuestaBot,"🛍️ ¡Gracias por tu compra en Ciber Max! 💚");
  assertEquals(result.respuestaBot.includes("Recibimos tu captura de pago y tus datos"),false);
  assertEquals(result.respuestaBot.includes("Verificaremos tu pago"),false);
  assertEquals(result.respuestaBot.includes("Tu pago está pendiente de verificación. El comprobante se emitirá después de la aprobación."),false);
  assertEquals(result.respuestaBot.includes("Se verificó correctamente tu pago"),false);
  assertStringIncludes(result.respuestaBot,"🪪 TRAER SU DNI");
  assertStringIncludes(result.respuestaBot,"N. Ir al menú principal");
});

Deno.test("recojo y delivery muestran el texto solicitado con DNI o RUC sin conceder aprobación interna", async () => {
  for (const method of ["pickup", "delivery"] as const) {
    for (const document of ["12345678", "20123456789"]) {
      const id = `manual-${method}-${document.length}`;
      const { store, bot } = await setup(id);
      const initial = (await store.get(id))!;
      initial.deliveryMethod = method;
      initial.flow = method === "delivery" ? "DELIVERY_PAYMENT" : "PICKUP_PAYMENT";
      initial.delivery = method === "delivery" ? {
        address: "Dirección de entrega", productTotal: 850, shippingCost: 6, total: 856,
      } : undefined;
      await store.save(initial);
      await bot().respond(id, document, { id: "payment-photo" });
      const before = await bot().respond(id, "se ha verificado correctamente mi pago");
      assertStringIncludes(before.respuestaBot, "📩 Recibimos tu captura de pago y tu DNI o RUC.\n✅ Se ha verificado tu pago correctamente.");
      assertEquals(before.respuestaBot.includes("Vamos a verificar tu pago"), false);
      assertEquals((await store.get(id))?.payment?.status, "pending_verification");
      assertEquals((await store.get(id))?.payment?.verifiedAt, undefined);
      // Simula la revisión administrativa del asesor; la captura no concede aprobación.
      const reviewed = (await store.get(id))!;
      reviewed.payment!.status = "verified";
      reviewed.payment!.verifiedAt = "2026-12-04T14:00:00Z";
      await store.save(reviewed);
      const approved = await bot().respond(id, "comprobantes");
      assertStringIncludes(approved.respuestaBot, "📩 Recibimos tu captura de pago y tu DNI o RUC.\n✅ Se ha verificado tu pago correctamente.\n\n🧾 ¿Qué tipo de comprobante deseas recibir?");
      assertEquals(approved.respuestaBot.includes("Este proceso puede tardar"), false);
      assertEquals(approved.respuestaBot.includes("Vamos a verificar"), false);
      assertStringIncludes(approved.respuestaBot, "1. Boleta de venta");
      assertEquals(approved.respuestaBot.includes("2. Factura"), document.length === 11);
      assertEquals((await store.get(id))?.delivery, initial.delivery);
      const summary = await bot().respond(id, document.length === 11 ? "2" : "1");
      assertStringIncludes(summary.respuestaBot, "✅ Se ha verificado tu pago correctamente.");
      assertEquals(summary.respuestaBot.includes("Verificaremos tu pago"), false);
      assertEquals(summary.respuestaBot.includes("Recibimos tu captura de pago y tus datos"), false);
      assertEquals((await store.get(id))?.payment?.receiptStatus, "pending_issuance");
      assertEquals((await store.get(id))?.payment?.status, "verified");
    }
  }
});

Deno.test("una captura o documento diferente descarta la aprobación del comprobante anterior", async () => {
  for (const change of ["image", "document"]) {
    const { store, bot } = await setup(change);
    const context = (await store.get(change))!;
    context.payment = { imageId: "old-photo", document: "12345678", documentType: "DNI", status: "verified", verifiedAt: "2026-11-26T17:00:00Z" };
    await store.save(context);
    const result = await bot().respond(change, change === "document" ? "87654321" : "12345678", change === "image" ? { id: "new-photo" } : undefined);
    assertEquals((await store.get(change))?.payment?.status, "pending_verification");
    assertEquals((await store.get(change))?.payment?.verifiedAt, undefined);
    assertStringIncludes(result.respuestaBot, "✅ Se ha verificado tu pago correctamente.");
  }
});

Deno.test("sesión antigua de factura conserva la captura de RUC y aprobación manual", async () => {
  const { store, bot } = await setup("approved-invoice");
  await bot().respond("approved-invoice", "12345678", { id: "photo" });
  const context = (await store.get("approved-invoice"))!;
  context.payment!.status = "verified";
  context.payment!.receiptType = "factura";
  context.flow = "INVOICE_DETAILS";
  await store.save(context);
  assertStringIncludes((await bot().respond("approved-invoice", "2")).respuestaBot, "✅ Se ha verificado tu pago correctamente.");
  assertStringIncludes((await bot().respond("approved-invoice", "RUC inválido")).respuestaBot, "✅ Se ha verificado tu pago correctamente.");
  assertStringIncludes((await bot().respond("approved-invoice", "20123456789")).respuestaBot, "✅ Se ha verificado tu pago correctamente.");
});

Deno.test("rastreo resume esta compra y conserva aprobación manual sin usar un pedido anterior", async () => {
  for (const method of ["pickup", "delivery"] as const) {
    for (const status of ["pending_verification", "verified"] as const) {
      const id = `tracking-${method}-${status}`;
      const { store } = await setup(id);
      const context = (await store.get(id))!;
      context.flow = "RECEIPT_COMPLETE";
      context.deliveryMethod = method;
      context.delivery = method === "delivery" ? {
        address: "Dirección de esta compra", productTotal: 850, shippingCost: 6, total: 856,
      } : undefined;
      context.payment = { imageId: "proof", document: "20123456789", documentType: "RUC",
        status, receiptType: "factura", receiptStatus: "pending_issuance" };
      context.orderContext = { example: true, selectedId: "previous", orders: [{
        id: "previous", code: "PED-000125", status: "En camino", items: [{name: "Otro producto", quantity: 1, subtotal: 10}],
        date: "2026-11-01", deliveryMethod: "Delivery", shippingCost: 0, total: 10, paymentStatus: "Pagado",
      }] };
      await store.save(context);
      const savedPayment = structuredClone(context.payment);
      const makeBot = () => new ChatbotService(new EcommerceApi("https://api.test", 1000, () => {
        throw new Error("El rastreo de la compra no consulta catálogo");
      }), store, { example: false, lookup: () => { throw new Error("No asociar pedidos sin código"); } });
      const result = await makeBot().respond(id, "📦 Rastrear pedido");
      assertEquals(result.intent, "PURCHASE_TRACKING");
      assertStringIncludes(result.respuestaBot, "Producto: Impresora");
      assertStringIncludes(result.respuestaBot, `Total: S/ ${method === "delivery" ? "856.00" : "850.00"}`);
      assertStringIncludes(result.respuestaBot, "━━━━━━━━━━━━━━\n📋 *ESTADO DEL PEDIDO*\n\n⏳ *Pendiente de confirmación de la tienda*\n━━━━━━━━━━━━━━");
      for (const unrelated of ["PED-000125", "Otro producto", "En camino", "DEMOSTRACIÓN",
        "💳 Pago:", "Comprobante solicitado:", "Emisión del comprobante:", "📦 Preparación:",
        "Disponibilidad para recojo:", "Despacho y entrega:", "Volver al resumen", "Ver resumen"]) {
        assertEquals(result.respuestaBot.includes(unrelated), false);
      }
      assertEquals((await store.get(id))?.flow, "PURCHASE_TRACKING");
      assertEquals((await store.get(id))?.payment, savedPayment);
      if (status === "pending_verification") {
        const reviewed = (await store.get(id))!;
        reviewed.payment!.status = "verified";
        await store.save(reviewed);
        assertEquals((await makeBot().respond(id, "1")).respuestaBot, result.respuestaBot);
        assertEquals((await store.get(id))?.payment?.status, "verified");
      }
      assertEquals((await makeBot().respond(id, "0")).intent, "RECEIPT_COMPLETE");
      assertEquals((await makeBot().respond(id, "1")).intent, "PURCHASE_TRACKING");
      assertEquals((await makeBot().respond(id, "N")).intent, "GREETING");
      assertEquals((await store.get(id))?.flow, "MAIN_MENU");
    }
  }
});
