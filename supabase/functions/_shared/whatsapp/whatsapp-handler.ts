import { extractIncomingTextMessages, verifyMetaSignature } from "./meta-webhook.ts";
import type { ChatbotService } from "../conversation/chatbot-service.ts";
import type { WhatsAppSender } from "./whatsapp-client.ts";
import type { WhatsAppEventStore } from "./whatsapp-event-store.ts";

export interface WhatsAppHandlerDependencies {
  appSecret: string;
  eventStore: WhatsAppEventStore;
  chatbot: Pick<ChatbotService, "respond">;
  sender: WhatsAppSender;
  waitUntil: (promise: Promise<unknown>) => void;
}

export async function handleWhatsAppPost(
  rawBody: string,
  signature: string | null,
  dependencies: WhatsAppHandlerDependencies,
): Promise<Response> {
  if (!dependencies.appSecret) return Response.json({ error: "META_APP_SECRET no configurado" }, { status: 500 });
  if (!await verifyMetaSignature(rawBody, signature, dependencies.appSecret)) {
    return Response.json({ error: "Firma de Meta inválida" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }

  const messages = extractIncomingTextMessages(payload);
  let queued = 0;
  let duplicates = 0;
  for (const message of messages) {
    const inserted = await dependencies.eventStore.enqueue(message);
    if (!inserted) {
      duplicates += 1;
      continue;
    }
    queued += 1;
    dependencies.waitUntil(processWhatsAppEvent(message.messageId, dependencies));
  }

  return Response.json({ received: true, queued, duplicates, ignored: messages.length === 0 });
}

export async function processWhatsAppEvent(messageId: string, dependencies: WhatsAppHandlerDependencies): Promise<void> {
  let event;
  try {
    event = await dependencies.eventStore.claim(messageId);
  } catch (error) {
    console.error(`No se pudo reclamar el mensaje WhatsApp ${messageId}:`, error);
    return;
  }
  if (!event) return;

  try {
    const result = await dependencies.chatbot.respond(event.conversationId, event.text);
    await dependencies.sender.sendText(event.from, result.respuestaBot);
    await dependencies.eventStore.markSent(messageId);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error desconocido";
    console.error(`No se pudo procesar el mensaje WhatsApp ${messageId}:`, error);
    try {
      await dependencies.eventStore.markFailed(messageId, message);
    } catch (markError) {
      console.error(`No se pudo guardar el fallo del mensaje WhatsApp ${messageId}:`, markError);
    }
  }
}
