import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { ChatbotService } from "./chatbot-service.ts";
import { InMemoryContextStore } from "./context-store.ts";
import { EcommerceApi } from "../api/ecommerce-api.ts";

const address="Junín / Huancayo / Chilca / Huancavelica y 9 de Diciembre";
async function setup(id: string, price: number | string = 100) {
  const store=new InMemoryContextStore();
  const product={id:4,name:"Producto seleccionado",price,stock:2};
  await store.save({conversationId:id,flow:"PRODUCT_DETAIL",selectedProduct:product,lastProducts:[product],listingOffset:0,updatedAt:new Date().toISOString()});
  const api=new EcommerceApi("https://api.test",1000,()=>{throw new Error("No modifica pedidos ni emite comprobantes");});
  return {store,bot:()=>new ChatbotService(api,store)};
}

Deno.test("Delivery solicita dirección y calcula precio con IGV más S/ 6 de envío",async()=>{
  for(const [price,amount,total] of [[100,"100.00","106.00"],[850,"850.00","856.00"],["2249.10","2249.10","2255.10"]] as const){
    const id=String(price);
    const {store,bot}=await setup(id,price);
    await bot().respond(id,"1");
    const prompt=await bot().respond(id,"2");
    assertEquals(prompt.intent,"DELIVERY_ADDRESS");
    for(const text of ["📍 Departamento / Provincia / Distrito", "Junín / Huancayo / Chilca", "P. Volver al listado de productos", "N. Volver al menú principal"]) assertStringIncludes(prompt.respuestaBot,text);
    const quote=await bot().respond(id,address);
    assertEquals(quote.intent,"DELIVERY_PAYMENT");
    assertStringIncludes(quote.respuestaBot,"⚠️ *Importante:* Después de enviar tu captura de pago y tu DNI o RUC, la verificación puede tardar unos minutos.");
    for(const text of ["🛍️ *Producto:* Producto seleccionado",`Precio del producto (incluye IGV):* S/ ${amount}`,"Costo de envío:* S/ 6.00",`Total a pagar (incluye IGV):* 👉 *S/ ${total}* 👈`,"Yape y Plin: 99999999","BCP: 123423423412","Interbank: 123234231","DNI o RUC","P. Volver al listado de productos","N. Volver al menú principal"]) assertStringIncludes(quote.respuestaBot,text);
    assertEquals(quote.respuestaBot.indexOf("💰 *Total a pagar") < quote.respuestaBot.indexOf("💳 *PAGUE POR ESTOS MEDIOS:*"),true);
    assertEquals((await store.get(id))?.delivery,{address,productTotal:Number(price),shippingCost:6,total:Number(total)});
    assertEquals((await store.get(id))?.deliveryMethod,"delivery");
    assertEquals((await store.get(id))?.payment?.status,"pending_verification");
  }
});

Deno.test("Delivery comparte foto, DNI/RUC y boleta o factura con el flujo de recojo",async()=>{
  for(const [choice,document] of [["1","12345678"],["2","20123456789"]]) {
    const {store,bot}=await setup(choice);
    await bot().respond(choice,"1");
    await bot().respond(choice,"2");
    await bot().respond(choice,address);
    const request=await bot().respond(choice,"",{id:"delivery-photo"});
    assertEquals(request.intent,"DELIVERY_PAYMENT");
    const receipt=await bot().respond(choice,document);
    assertEquals(receipt.intent,"RECEIPT_TYPE");
    assertStringIncludes(receipt.respuestaBot,"1. Boleta de venta");
    assertEquals(receipt.respuestaBot.includes("2. Factura"),document.length === 11);
    const result=await bot().respond(choice,choice);
    assertEquals(result.intent,"RECEIPT_COMPLETE");
    assertStringIncludes(result.respuestaBot,"🛍️ ¡Gracias por tu compra en Ciber Max! 💚");
    assertEquals(result.respuestaBot.includes("Verificaremos tu pago"),false);
    assertEquals(result.respuestaBot.includes("Recibimos tu captura de pago y tus datos"),false);
    assertEquals(result.respuestaBot.includes("TRAER SU DNI PARA LA ENTREGA DEL PRODUCTO"),false);
    assertStringIncludes(result.respuestaBot,choice==="1"?"Boleta: enlace pendiente de emisión":"Factura: enlace pendiente de emisión");
    for (const url of ["https://www.instagram.com/tiendacibermax/", "https://www.facebook.com/tiendascibermax", "https://www.tiktok.com/@cm.tiendadigital"]) assertStringIncludes(result.respuestaBot,url);
    assertEquals(result.respuestaBot.includes("P. Volver al listado de productos"),false);
    assertStringIncludes(result.respuestaBot,"N. Ir al menú principal");
    assertEquals((await store.get(choice))?.delivery?.address,address);
    assertEquals((await store.get(choice))?.payment?.imageId,"delivery-photo");
    assertEquals((await bot().respond(choice,"P")).intent,"LIST_PRODUCTS");
  }
});

Deno.test("Delivery permite P y N mientras espera dirección o pago",async()=>{
  for(const stage of ["address","payment"]) for(const command of ["P","N"]){
    const {store,bot}=await setup(stage+command);
    const id=stage+command;
    await bot().respond(id,"1");
    await bot().respond(id,"2");
    if(stage==="payment") await bot().respond(id,address);
    assertEquals((await bot().respond(id,command)).intent,command==="P"?"LIST_PRODUCTS":"GREETING");
    assertEquals((await store.get(id))?.flow,command==="P"?"PRODUCTS":"MAIN_MENU");
  }
});

Deno.test("Delivery no acepta dirección vacía ni fabrica totales si el precio es inválido",async()=>{
  const {store,bot}=await setup("invalid","sin precio");
  await bot().respond("invalid","1");
  await bot().respond("invalid","2");
  assertEquals((await bot().respond("invalid","123")).intent,"DELIVERY_ADDRESS");
  assertEquals((await bot().respond("invalid","",{id:"photo"})).intent,"DELIVERY_ADDRESS");
  const result=await bot().respond("invalid",address);
  assertStringIncludes(result.respuestaBot,"precio válido");
  assertEquals((await store.get("invalid"))?.delivery,undefined);
  assertEquals((await store.get("invalid"))?.flow,"DELIVERY_ADDRESS");
});
