export interface IncomingWhatsAppMessage {
  messageId: string;
  from: string;
  text: string;
  conversationId: string;
  phoneNumberId?: string;
  payload: unknown;
}

interface MetaMessage {
  id?: unknown;
  from?: unknown;
  type?: unknown;
  text?: { body?: unknown };
}

interface MetaChangeValue {
  metadata?: { phone_number_id?: unknown };
  messages?: MetaMessage[];
}

interface MetaWebhookPayload {
  object?: unknown;
  entry?: Array<{ changes?: Array<{ field?: unknown; value?: MetaChangeValue }> }>;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export async function createMetaSignature(rawBody: string, appSecret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  return `sha256=${bytesToHex(new Uint8Array(signature))}`;
}

export async function verifyMetaSignature(
  rawBody: string,
  receivedSignature: string | null,
  appSecret: string,
): Promise<boolean> {
  if (!receivedSignature || !receivedSignature.startsWith("sha256=") || !appSecret) return false;
  const expected = await createMetaSignature(rawBody, appSecret);
  return constantTimeEqual(receivedSignature, expected);
}

export function verifyMetaChallenge(
  mode: string | null,
  verifyToken: string | null,
  challenge: string | null,
  expectedToken: string,
): Response {
  if (mode === "subscribe" && Boolean(challenge) && Boolean(expectedToken) && verifyToken === expectedToken) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

export function isWhatsAppWebhookPayload(payload: unknown): payload is MetaWebhookPayload {
  return Boolean(
    payload &&
      typeof payload === "object" &&
      (payload as MetaWebhookPayload).object === "whatsapp_business_account" &&
      Array.isArray((payload as MetaWebhookPayload).entry),
  );
}

export function extractIncomingTextMessages(payload: unknown): IncomingWhatsAppMessage[] {
  if (!isWhatsAppWebhookPayload(payload)) return [];
  const messages: IncomingWhatsAppMessage[] = [];

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "messages" || !change.value?.messages) continue;
      const phoneNumberId = typeof change.value.metadata?.phone_number_id === "string"
        ? change.value.metadata.phone_number_id
        : undefined;

      for (const message of change.value.messages) {
        if (
          message.type !== "text" ||
          typeof message.id !== "string" ||
          typeof message.from !== "string" ||
          typeof message.text?.body !== "string" ||
          !message.text.body.trim()
        ) continue;

        messages.push({
          messageId: message.id,
          from: message.from,
          text: message.text.body,
          conversationId: `whatsapp:${message.from}`,
          phoneNumberId,
          payload,
        });
      }
    }
  }

  return messages;
}
