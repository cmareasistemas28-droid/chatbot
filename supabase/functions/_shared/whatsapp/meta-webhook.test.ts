import { assert } from "jsr:@std/assert@1/assert";
import { assertEquals } from "jsr:@std/assert@1/equals";
import {
  createMetaSignature,
  extractIncomingTextMessages,
  verifyMetaChallenge,
  verifyMetaSignature,
} from "./meta-webhook.ts";
import { handleWhatsAppPost } from "./whatsapp-handler.ts";
import { InMemoryWhatsAppEventStore } from "./whatsapp-event-store.ts";

const secret = "test-meta-app-secret";
const payload = {
  object: "whatsapp_business_account",
  entry: [{
    id: "business-account-id",
    changes: [{
      field: "messages",
      value: {
        metadata: { phone_number_id: "phone-number-id" },
        messages: [{
          from: "51999999999",
          id: "wamid.TEST-001",
          timestamp: "1762120000",
          type: "text",
          text: { body: "Listame las categorias" },
        }],
        statuses: [{ id: "wamid.STATUS-001", status: "delivered" }],
      },
    }],
  }],
};

Deno.test("verifica el challenge GET de Meta", async () => {
  const response = verifyMetaChallenge("subscribe", "verify-token", "12345", "verify-token");
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "12345");
});

Deno.test("valida X-Hub-Signature-256 sobre el cuerpo original", async () => {
  const rawBody = JSON.stringify(payload);
  const signature = await createMetaSignature(rawBody, secret);
  assert(await verifyMetaSignature(rawBody, signature, secret));
  assert(!(await verifyMetaSignature(`${rawBody} `, signature, secret)));
});

Deno.test("conserva la extracción de texto e ignora estados", () => {
  const messages = extractIncomingTextMessages(payload);
  assertEquals(messages.length, 1);
  assertEquals(messages[0].messageId, "wamid.TEST-001");
  assertEquals(messages[0].from, "51999999999");
  assertEquals(messages[0].conversationId, "whatsapp:51999999999");
});

Deno.test("encola la recepción, responde rápido y deduplica por message.id", async () => {
  const rawBody = JSON.stringify(payload);
  const signature = await createMetaSignature(rawBody, secret);
  const eventStore = new InMemoryWhatsAppEventStore();
  const jobs: Promise<unknown>[] = [];
  const sent: Array<{ to: string; body: string }> = [];

  const dependencies = {
    appSecret: secret,
    eventStore,
    chatbot: { respond: async () => ({ intent: "LIST_CATEGORIES", respuestaBot: "Categorías" }) },
    sender: { sendText: async (to: string, body: string) => { sent.push({ to, body }); } },
    waitUntil: (job: Promise<unknown>) => { jobs.push(job); },
  };

  const first = await handleWhatsAppPost(rawBody, signature, dependencies);
  assertEquals(first.status, 200);
  assertEquals(await first.json(), { received: true, queued: 1, duplicates: 0, ignored: false });
  await Promise.all(jobs);
  assertEquals(sent, [{ to: "51999999999", body: "Categorías" }]);

  const second = await handleWhatsAppPost(rawBody, signature, dependencies);
  assertEquals(await second.json(), { received: true, queued: 0, duplicates: 1, ignored: false });
});

Deno.test("webhook firmado recibe foto, conserva metadata en payload y luego solicita comprobante", async()=>{
  const { ChatbotService } = await import("../conversation/chatbot-service.ts");
  const { InMemoryContextStore } = await import("../conversation/context-store.ts");
  const { EcommerceApi } = await import("../api/ecommerce-api.ts");
  const contexts = new InMemoryContextStore();
  const conversationId="whatsapp:51999999999";
  await contexts.save({conversationId,flow:"PICKUP_PAYMENT",selectedProduct:{id:4,name:"Impresora",price:850,stock:2},lastProducts:[],listingOffset:0,updatedAt:new Date().toISOString()});
  const eventStore=new InMemoryWhatsAppEventStore();
  const claim=eventStore.claim.bind(eventStore);
  // Simula el evento reclamado de PostgreSQL: la imagen se recupera desde payload.
  eventStore.claim=async(id)=>{const event=await claim(id);return event?{...event,image:undefined}:null;};
  const messages=[{from:"51999999999",id:"image-1",type:"image",image:{id:"media-123"}},
    {from:"51999999999",id:"dni-1",type:"text",text:{body:"DNI 12345678"}}];
  const body=JSON.stringify({object:"whatsapp_business_account",entry:[{changes:[{field:"messages",value:{messages}}]}]});
  const extracted=extractIncomingTextMessages(JSON.parse(body));
  assertEquals(extracted[0].image,{id:"media-123"});
  assertEquals(extracted[0].text,"");
  const jobs:Promise<unknown>[]=[];
  const sent:string[]=[];
  const deps={appSecret:secret,eventStore,chatbot:new ChatbotService(new EcommerceApi("https://api.test"),contexts),
    sender:{sendText:async(_to:string,text:string)=>{sent.push(text);}},waitUntil:(job:Promise<unknown>)=>{jobs.push(job);}};
  const rejected=await handleWhatsAppPost(body,"sha256=invalid",deps);
  assertEquals(rejected.status,401);
  assertEquals(sent,[]);
  const result=await handleWhatsAppPost(body,await createMetaSignature(body,secret),deps);
  assertEquals(result.status,200);
  await Promise.all(jobs);
  assertEquals(sent.length,2);
  assert(sent[0].includes("tu DNI"));
  assert(sent[1].includes("¿Qué tipo de comprobante deseas recibir?"));
  assertEquals((await contexts.get(conversationId))?.payment?.imageId,"media-123");
  assertEquals((await contexts.get(conversationId))?.payment?.status,"pending_verification");
  const duplicate=await handleWhatsAppPost(body,await createMetaSignature(body,secret),deps);
  assertEquals((await duplicate.json()).duplicates,2);
});

Deno.test("extrae la foto con DNI en caption y descarta imagen sin id",()=>{
  const p={object:"whatsapp_business_account",entry:[{changes:[{field:"messages",value:{messages:[
    {from:"51999999999",id:"photo-caption",type:"image",image:{id:"media-id",caption:"DNI 12345678"}},
    {from:"51999999999",id:"photo-invalid",type:"image",image:{caption:"12345678"}},
  ]}}]}]};
  const extracted=extractIncomingTextMessages(p);
  assertEquals(extracted.length,1);
  assertEquals(extracted[0].text,"DNI 12345678");
  assertEquals(extracted[0].image?.id,"media-id");
});
