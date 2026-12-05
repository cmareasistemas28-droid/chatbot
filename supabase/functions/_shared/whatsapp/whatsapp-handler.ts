import { extractIncomingTextMessages, verifyMetaSignature } from "./meta-webhook.ts";
import type { ChatbotService } from "../conversation/chatbot-service.ts";
import type { WhatsAppSender } from "./whatsapp-client.ts";
import type { WhatsAppEventStore } from "./whatsapp-event-store.ts";
import { createInteractiveMenu } from "./interactive-menu.ts";
import { timeOperation } from "../performance-log.ts";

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
  const conversationJobs = new Map<string, Promise<void>>();
  for (const message of messages) {
    const inserted = await timeOperation("whatsapp.queue.enqueue", () => dependencies.eventStore.enqueue(message));
    if (!inserted) {
      duplicates += 1;
      continue;
    }
    queued += 1;
    const previous = conversationJobs.get(message.conversationId) ?? Promise.resolve();
    const job = previous.then(() => processWhatsAppEvent(message.messageId, dependencies));
    conversationJobs.set(message.conversationId, job);
    dependencies.waitUntil(job);
  }

  return Response.json({ received: true, queued, duplicates, ignored: messages.length === 0 });
}

export async function processWhatsAppEvent(messageId: string, dependencies: WhatsAppHandlerDependencies): Promise<void> {
  let event;
  try {
    event = await timeOperation("whatsapp.queue.claim", () => dependencies.eventStore.claim(messageId));
  } catch (error) {
    console.error(`No se pudo reclamar el mensaje WhatsApp ${messageId}:`, error);
    return;
  }
  if (!event) return;

  try {
    // El payload ya se conserva en PostgreSQL y permite recuperar la imagen tras reclamar el evento.
    const image = event.image ?? extractIncomingTextMessages(event.payload).find((message) => message.messageId === event.messageId)?.image;
    const result = await timeOperation("chatbot.respond", () => dependencies.chatbot.respond(event.conversationId, event.text, image));
    const menu = createInteractiveMenu(result.intent, result.respuestaBot);
    await timeOperation("whatsapp.send", async () => {
      if (menu && dependencies.sender.sendInteractive) {
        if (menu.precedingText) await dependencies.sender.sendText(event.from, menu.precedingText);
        await dependencies.sender.sendInteractive(event.from, menu.interactive);
        for (const additional of menu.additionalInteractive ?? []) {
          await dependencies.sender.sendInteractive(event.from, additional);
        }
      } else {
        await dependencies.sender.sendText(event.from, result.respuestaBot);
      }
    });
    await timeOperation("whatsapp.queue.complete", () => dependencies.eventStore.markSent(messageId));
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
