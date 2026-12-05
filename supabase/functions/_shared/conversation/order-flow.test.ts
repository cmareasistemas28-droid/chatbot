import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { ChatbotService } from "./chatbot-service.ts";
import { InMemoryContextStore } from "./context-store.ts";
import { EcommerceApi } from "../api/ecommerce-api.ts";
import { ExampleOrderSource } from "../api/orders-api.ts";

function setup(){
  const store=new InMemoryContextStore();
  const source=new ExampleOrderSource();
  const api=new EcommerceApi("https://api.test",1000,()=>{throw new Error("Pedidos no consulta catálogo");});
  return {store,bot:()=>new ChatbotService(api,store,source)};
}

Deno.test("ejemplo: un código PED abre exactamente el pedido solicitado",async()=>{
  for(const query of ["ped-000125","PED-000125"]){
    const {store,bot}=setup();
    await bot().respond(query,"Hola");
    const prompt=await bot().respond(query,"2");
    assertStringIncludes(prompt.respuestaBot,"📦 ¡Vamos a consultar tu pedido!");
    assertStringIncludes(prompt.respuestaBot,"0. Ir al menú principal");
    const result=await bot().respond(query,query);
    assertEquals(result.intent,"ORDER_DETAIL");
    for(const text of ["Pedido de ejemplo #PED-000125", "🚚 En camino", "SSD WD Blue SN580 1 TB", "Cantidad: 2 unidades", "Precio: S/ 620.00", "07/11/2026", "Método de entrega: Delivery", "Av. Ferrocarril 1250", "S/ 6.00", "Total: S/ 626.00", "Estado del pago: Pagado", "1. Reportar un problema", "2. Conversar con un asesor", "4. Ir al menú principal"]) assertStringIncludes(result.respuestaBot,text);
    assertEquals((await store.get(query))?.orderContext?.selectedId,"example-125");
    assertEquals((await store.get(query))?.flow,"ORDER_DETAIL");
    for (const removed of ["DEMOSTRACIÓN", "Hemos encontrado tu pedido", "3. Consultar otro pedido", "N. Volver al menú principal"]) {
      assertEquals(result.respuestaBot.includes(removed), false);
    }
  }
});

Deno.test("otros pedidos conserva orden e IDs y elegir 2 abre la laptop PED-000126",async()=>{
  const {store,bot}=setup();
  await bot().respond("list","2");
  await bot().respond("list","PED-000125");
  const list=await bot().respond("list","3");
  assertEquals(list.intent,"ORDER_LIST");
  assertStringIncludes(list.respuestaBot,"1. Pedido PED-000125");
  assertStringIncludes(list.respuestaBot,"2. Pedido PED-000126");
  assertStringIncludes(list.respuestaBot,"3. Pedido PED-000127");
  assertEquals((await bot().respond("list","99")).intent,"ORDER_LIST");
  const detail=await bot().respond("list","2");
  assertEquals(detail.intent,"ORDER_DETAIL");
  assertStringIncludes(detail.respuestaBot,"Pedido de ejemplo #PED-000126");
  assertStringIncludes(detail.respuestaBot,"Laptop Lenovo IdeaPad");
  assertStringIncludes(detail.respuestaBot,"S/ 2,500.00");
  assertEquals(detail.respuestaBot.includes("SSD WD"),false);
  assertEquals((await store.get("list"))?.orderContext?.selectedId,"example-126");
  assertEquals((await bot().respond("list","4")).intent,"GREETING");
  assertEquals((await store.get("list"))?.flow,"MAIN_MENU");
});

Deno.test("reporte y asesoría se vinculan al pedido, 0 y N regresan al menú",async()=>{
  for(const option of ["1","2"]){
    const {store,bot}=setup();
    await bot().respond(option,"2");
    await bot().respond(option,"PED-000126");
    assertEquals((await bot().respond(option,option)).intent,option==="1"?"ORDER_PROBLEM":"ORDER_ADVISOR");
    await bot().respond(option,"Mi consulta del pedido");
    assertEquals((await store.get(option))?.supportRequest?.details,"PED-000126: Mi consulta del pedido");
    assertEquals((await bot().respond(option,"N")).intent,"GREETING");
    await bot().respond(option,"2");
    assertEquals((await bot().respond(option,"0")).intent,"GREETING");
  }
});

Deno.test("búsqueda inválida o inexistente no inventa un pedido",async()=>{
  const {bot}=setup();
  await bot().respond("missing","2");
  assertEquals((await bot().respond("missing","123")).intent,"ORDER_SUPPORT");
  const result=await bot().respond("missing","PED-999999");
  assertStringIncludes(result.respuestaBot,"No encontramos pedidos");
  assertEquals(result.respuestaBot.includes("Hemos encontrado tu pedido"),false);
});

Deno.test("disabled desactiva explícitamente los pedidos de ejemplo",async()=>{
  const old=Deno.env.get("ORDER_LOOKUP_MODE");
  Deno.env.set("ORDER_LOOKUP_MODE","disabled");
  const original=console.error;
  console.error=()=>{};
  try{
    const bot=new ChatbotService(new EcommerceApi("https://api.test"),new InMemoryContextStore());
    await bot.respond("production","2");
    const result=await bot.respond("production","PED-000125");
    assertStringIncludes(result.respuestaBot,"servicio de pedidos reales aún no está configurado");
    assertEquals(result.respuestaBot.includes("SSD WD"),false);
    assertEquals(result.respuestaBot.includes("Hemos encontrado tu pedido"),false);
  }finally{
    console.error=original;
    if(old===undefined)Deno.env.delete("ORDER_LOOKUP_MODE");else Deno.env.set("ORDER_LOOKUP_MODE",old);
  }
});

Deno.test("DNI numérico abre el pedido más reciente, sin interpretarlo como código PED",async()=>{
  for(const document of ["12345678","789456152"]){
    const {store,bot}=setup();
    await bot().respond(document,"2");
    const latest=await bot().respond(document,document);
    assertEquals(latest.intent,"ORDER_DETAIL");
    assertStringIncludes(latest.respuestaBot,"Pedido de ejemplo #PED-000127");
    assertStringIncludes(latest.respuestaBot,"Teclado Logitech");
    assertStringIncludes(latest.respuestaBot,"3. Ver otro pedido");
    assertEquals((await store.get(document))?.orderContext?.lookupType,"document");
    assertEquals((await store.get(document))?.orderContext?.selectedId,"example-127");
    assertEquals((await bot().respond(document,"3")).intent,"ORDER_LIST");
    const first=await bot().respond(document,"1");
    assertStringIncludes(first.respuestaBot,"Pedido de ejemplo #PED-000125");
  }
});

Deno.test("DNI: último pedido aunque esté entregado, lista solo pendientes y selecciona el ID filtrado", async () => {
  const seed = (await new ExampleOrderSource().lookup("12345678", "test")).orders[0];
  const orders = [
    { ...seed, id: "done", code: "PED-000201", status: "Entregado", date: "2026-11-25" },
    { ...seed, id: "prepare", code: "PED-000202", status: " En preparación ", date: "2026-11-20" },
    { ...seed, id: "cancel", code: "PED-000203", status: "Cancelado", date: "2026-11-21" },
    { ...seed, id: "unpaid", code: "PED-000204", status: "Pendiente de pago", date: "2026-11-22" },
    { ...seed, id: "complete", code: "PED-000205", status: "Completado", date: "2026-11-23" },
    { ...seed, id: "unknown", code: "PED-000206", status: "Desconocido", date: "2026-11-24" },
  ];
  const store = new InMemoryContextStore();
  const makeBot = () => new ChatbotService(new EcommerceApi("https://api.test"), store, {
    example: true, lookup: () => Promise.resolve({ orders }),
  });
  await makeBot().respond("filtered", "Hola");
  await makeBot().respond("filtered", "2");
  const latest = await makeBot().respond("filtered", "12345678");
  assertStringIncludes(latest.respuestaBot, "Pedido de ejemplo #PED-000201");
  assertEquals((await store.get("filtered"))?.orderContext?.lookupType, "document");
  const list = await makeBot().respond("filtered", "3");
  assertStringIncludes(list.respuestaBot, "Tus pedidos pendientes");
  assertStringIncludes(list.respuestaBot, "1. Pedido PED-000202");
  assertStringIncludes(list.respuestaBot, "2. Pedido PED-000204");
  for (const code of ["201", "203", "205", "206"]) {
    assertEquals(list.respuestaBot.includes(`PED-000${code}`), false);
  }
  assertEquals((await makeBot().respond("filtered", "3")).respuestaBot, list.respuestaBot);
  const chosen = await makeBot().respond("filtered", "2");
  assertStringIncludes(chosen.respuestaBot, "Pedido de ejemplo #PED-000204");
  assertStringIncludes(chosen.respuestaBot, "3. Ver otro pedido");
  assertEquals((await store.get("filtered"))?.orderContext?.selectedId, "unpaid");
  assertEquals((await store.get("filtered"))?.orderContext?.orders.length, orders.length);
  await makeBot().respond("filtered", "1");
  const reported = await makeBot().respond("filtered", "Mi consulta");
  assertStringIncludes(reported.respuestaBot, "3. Ver otro pedido");
});

Deno.test("DNI sin pendientes mantiene la salida al menú y no permite seleccionar pedidos cerrados", async () => {
  const seed = (await new ExampleOrderSource().lookup("12345678", "test")).orders[0];
  const store = new InMemoryContextStore();
  const bot = new ChatbotService(new EcommerceApi("https://api.test"), store, {
    example: true,
    lookup: () => Promise.resolve({ orders: [{ ...seed, status: "Entregado" }] }),
  });
  await bot.respond("empty", "2");
  await bot.respond("empty", "12345678");
  const list = await bot.respond("empty", "3");
  assertStringIncludes(list.respuestaBot, "No tienes pedidos pendientes");
  assertEquals(list.respuestaBot.includes("1. Pedido"), false);
  assertEquals((await bot.respond("empty", "1")).respuestaBot, list.respuestaBot);
  assertEquals((await store.get("empty"))?.flow, "ORDER_LIST");
  assertEquals((await bot.respond("empty", "0")).intent, "GREETING");
});

Deno.test("entrada inválida muestra el motivo y no solo repite la pregunta",async()=>{
  const {bot}=setup();
  await bot().respond("format","2");
  const response=await bot().respond("format","PED-789456152");
  assertEquals(response.intent,"ORDER_SUPPORT");
  assertStringIncludes(response.respuestaBot,"⚠️ Escribe un código como PED-000125 o tu DNI solo con números.");
});

Deno.test("PED-000125 abre el ejemplo directamente y desde otro pedido",async()=>{
  const {store,bot}=setup();
  const direct=await bot().respond("direct","PED-000125");
  assertEquals(direct.intent,"ORDER_DETAIL");
  assertStringIncludes(direct.respuestaBot,"Pedido de ejemplo #PED-000125");
  assertStringIncludes(direct.respuestaBot,"SSD WD Blue SN580 1 TB");
  assertStringIncludes(direct.respuestaBot,"Total: S/ 626.00");
  await bot().respond("direct","PED-000126");
  assertEquals((await store.get("direct"))?.orderContext?.selectedId,"example-126");
  const again=await bot().respond("direct","ped-000125");
  assertEquals(again.intent,"ORDER_DETAIL");
  assertStringIncludes(again.respuestaBot,"Pedido de ejemplo #PED-000125");
  assertEquals((await store.get("direct"))?.orderContext?.selectedId,"example-125");
});

Deno.test("sin variable de entorno PED-000125 devuelve el ejemplo solicitado",async()=>{
  const old=Deno.env.get("ORDER_LOOKUP_MODE");
  Deno.env.delete("ORDER_LOOKUP_MODE");
  try{
    const bot=new ChatbotService(new EcommerceApi("https://api.test"),new InMemoryContextStore());
    const response=await bot.respond("missing-env","PED-000125");
    assertEquals(response.intent,"ORDER_DETAIL");
    assertEquals(response.respuestaBot.includes("DEMOSTRACIÓN"),false);
    assertStringIncludes(response.respuestaBot,"Pedido de ejemplo #PED-000125");
    assertStringIncludes(response.respuestaBot,"En camino");
    assertStringIncludes(response.respuestaBot,"SSD WD Blue SN580 1 TB");
    assertEquals(response.respuestaBot.includes("servicio de pedidos reales aún no está configurado"),false);
  }finally{
    if(old===undefined)Deno.env.delete("ORDER_LOOKUP_MODE");else Deno.env.set("ORDER_LOOKUP_MODE",old);
  }
});
