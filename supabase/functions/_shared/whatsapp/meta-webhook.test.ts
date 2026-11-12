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

Deno.test("extrae solo mensajes de texto e ignora estados", () => {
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
