import { assert } from "jsr:@std/assert@1/assert";
import { InMemoryWhatsAppEventStore, SupabaseWhatsAppEventStore } from "./whatsapp-event-store.ts";

const message = {
  messageId: "wamid.TEST-503",
  from: "51999999999",
  text: "Hola",
  conversationId: "whatsapp:51999999999",
  payload: { object: "whatsapp_business_account" },
};

Deno.test("conserva deduplicación en el almacenamiento en memoria", async () => {
  const store = new InMemoryWhatsAppEventStore();
  assert(await store.enqueue(message));
  assert(!(await store.enqueue(message)));
});

Deno.test("expone diagnóstico seguro cuando Supabase REST devuelve 503", async () => {
  const request = async () => new Response(JSON.stringify({
    code: "PGRST000",
    message: "Could not connect with the database",
  }), { status: 503, headers: { "Content-Type": "application/json" } });
  const store = new SupabaseWhatsAppEventStore(new InMemoryWhatsAppEventStore(), request, {
    url: "https://example.supabase.co",
    key: "test-key-not-real",
  });

  let errorMessage = "";
  try {
    await store.enqueue(message);
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : String(error);
  }

  assert(errorMessage.includes("503"));
  assert(errorMessage.includes("PGRST000"));
  assert(!errorMessage.includes("test-key-not-real"));
  assert(!errorMessage.includes("51999999999"));
});
