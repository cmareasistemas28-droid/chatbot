import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { ChatbotService } from "../_shared/conversation/chatbot-service.ts";
import { isWhatsAppWebhookPayload, verifyMetaChallenge } from "../_shared/whatsapp/meta-webhook.ts";
import { WhatsAppCloudClient } from "../_shared/whatsapp/whatsapp-client.ts";
import { handleWhatsAppPost } from "../_shared/whatsapp/whatsapp-handler.ts";
import { createWhatsAppEventStore } from "../_shared/whatsapp/whatsapp-event-store.ts";

const chatbot = new ChatbotService();
const eventStore = createWhatsAppEventStore();
const whatsappClient = new WhatsAppCloudClient();

function scheduleInBackground(promise: Promise<unknown>): void {
  const runtime = (globalThis as typeof globalThis & {
    EdgeRuntime?: { waitUntil: (task: Promise<unknown>) => void };
  }).EdgeRuntime;

  if (runtime?.waitUntil) runtime.waitUntil(promise);
  else void promise.catch((error) => console.error("Error en tarea de WhatsApp en segundo plano:", error));
}

function verificationResponse(request: Request): Response {
  const url = new URL(request.url);
  return verifyMetaChallenge(
    url.searchParams.get("hub.mode"),
    url.searchParams.get("hub.verify_token"),
    url.searchParams.get("hub.challenge"),
    Deno.env.get("META_VERIFY_TOKEN") ?? "",
  );
}

Deno.serve(async (request: Request) => {
  if (request.method === "GET") return verificationResponse(request);
  if (request.method !== "POST") return Response.json({ error: "Método no permitido" }, { status: 405 });

  const rawBody = await request.text();
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }

  const signature = request.headers.get("x-hub-signature-256");
  const isMetaRequest = Boolean(signature) || isWhatsAppWebhookPayload(body);

  if (isMetaRequest) {
    try {
      return await handleWhatsAppPost(rawBody, signature, {
        appSecret: Deno.env.get("META_APP_SECRET") ?? "",
        eventStore,
        chatbot,
        sender: whatsappClient,
        waitUntil: scheduleInBackground,
      });
    } catch (error) {
      console.error("Error recibiendo webhook de WhatsApp:", error);
      return Response.json({ error: "No se pudo guardar el evento de WhatsApp" }, { status: 500 });
    }
  }

  const data = body as { conversationId?: unknown; mensaje?: unknown };
  const conversationId = typeof data.conversationId === "string" && data.conversationId.trim()
    ? data.conversationId.trim()
    : "anonymous-local";
  const mensaje = typeof data.mensaje === "string" ? data.mensaje : "";

  if (!mensaje.trim()) return Response.json({ error: "El campo 'mensaje' es obligatorio" }, { status: 400 });

  try {
    const result = await chatbot.respond(conversationId, mensaje);
    return Response.json({ conversationId, mensajeCliente: mensaje, ...result });
  } catch (error) {
    console.error("Error procesando mensaje local:", error);
    return Response.json({ error: "No se pudo procesar el mensaje" }, { status: 500 });
  }
});

