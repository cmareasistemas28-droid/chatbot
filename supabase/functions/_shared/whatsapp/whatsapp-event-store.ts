import type { IncomingWhatsAppMessage } from "./meta-webhook.ts";
import { getSupabaseServerKey, getSupabaseUrl } from "../supabase-env.ts";

export type WhatsAppEventStatus = "pending" | "processing" | "sent" | "failed";

export interface QueuedWhatsAppEvent extends IncomingWhatsAppMessage {
  status: WhatsAppEventStatus;
  attempts: number;
  lastError?: string;
}

export interface WhatsAppEventStore {
  enqueue(message: IncomingWhatsAppMessage): Promise<boolean>;
  claim(messageId: string): Promise<QueuedWhatsAppEvent | null>;
  markSent(messageId: string): Promise<void>;
  markFailed(messageId: string, error: string): Promise<void>;
}

export class InMemoryWhatsAppEventStore implements WhatsAppEventStore {
  private readonly events = new Map<string, QueuedWhatsAppEvent>();

  async enqueue(message: IncomingWhatsAppMessage): Promise<boolean> {
    if (this.events.has(message.messageId)) return false;
    this.events.set(message.messageId, { ...message, status: "pending", attempts: 0 });
    return true;
  }

  async claim(messageId: string): Promise<QueuedWhatsAppEvent | null> {
    const event = this.events.get(messageId);
    if (!event || event.status !== "pending") return null;
    event.status = "processing";
    event.attempts += 1;
    return event;
  }

  async markSent(messageId: string): Promise<void> {
    const event = this.events.get(messageId);
    if (event) event.status = "sent";
  }

  async markFailed(messageId: string, error: string): Promise<void> {
    const event = this.events.get(messageId);
    if (event) {
      event.status = "failed";
      event.lastError = error.slice(0, 1000);
    }
  }
}

interface SupabaseEventRow {
  message_id: string;
  from_number: string;
  message_text: string;
  conversation_id: string;
  phone_number_id?: string;
  payload: unknown;
  status: WhatsAppEventStatus;
  attempts: number;
  last_error?: string;
}

export class SupabaseWhatsAppEventStore implements WhatsAppEventStore {
  constructor(
    private readonly fallback: InMemoryWhatsAppEventStore,
    private readonly request: typeof fetch = fetch,
    private readonly configuration: { url?: string; key?: string } = {},
  ) {}

  private get url(): string { return this.configuration.url ?? getSupabaseUrl(); }
  private get key(): string { return this.configuration.key ?? getSupabaseServerKey(); }
  private get enabled(): boolean { return Boolean(this.url && this.key); }
  private headers(): HeadersInit { return { apikey: this.key, Authorization: `Bearer ${this.key}` }; }

  async enqueue(message: IncomingWhatsAppMessage): Promise<boolean> {
    if (!this.enabled) throw new Error("Supabase REST no configurado para la cola WhatsApp: falta SUPABASE_URL o una clave de servidor");
    const endpoint = `${this.url}/rest/v1/whatsapp_webhook_events`;
    const response = await this.request(endpoint, {
      method: "POST",
      headers: {
        ...this.headers(),
        "Content-Type": "application/json",
        Prefer: "resolution=ignore-duplicates,return=representation",
      },
      body: JSON.stringify({
        message_id: message.messageId,
        from_number: message.from,
        message_text: message.text,
        conversation_id: message.conversationId,
        phone_number_id: message.phoneNumberId,
        payload: message.payload,
        status: "pending",
      }),
    });
    if (!response.ok) throw await this.restError("enqueue", response, "/rest/v1/whatsapp_webhook_events");
    const rows = await response.json() as unknown[];
    return rows.length > 0;
  }

  async claim(messageId: string): Promise<QueuedWhatsAppEvent | null> {
    if (!this.enabled) throw new Error("Supabase REST no configurado para reclamar eventos WhatsApp");
    const response = await this.request(
      `${this.url}/rest/v1/whatsapp_webhook_events?message_id=eq.${encodeURIComponent(messageId)}&status=eq.pending`,
      {
        method: "PATCH",
        headers: { ...this.headers(), "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ status: "processing", attempts: 1, started_at: new Date().toISOString() }),
      },
    );
    if (!response.ok) throw await this.restError("claim", response, "/rest/v1/whatsapp_webhook_events");
    const rows = await response.json() as SupabaseEventRow[];
    const row = rows[0];
    if (!row) return null;
    return {
      messageId: row.message_id,
      from: row.from_number,
      text: row.message_text,
      conversationId: row.conversation_id,
      phoneNumberId: row.phone_number_id,
      payload: row.payload,
      status: row.status,
      attempts: row.attempts,
      lastError: row.last_error,
    };
  }

  async markSent(messageId: string): Promise<void> {
    if (!this.enabled) throw new Error("Supabase REST no configurado para marcar eventos WhatsApp");
    await this.update(messageId, { status: "sent", processed_at: new Date().toISOString() });
  }

  async markFailed(messageId: string, error: string): Promise<void> {
    if (!this.enabled) throw new Error("Supabase REST no configurado para registrar fallos WhatsApp");
    await this.update(messageId, { status: "failed", last_error: error.slice(0, 1000) });
  }

  private async update(messageId: string, body: Record<string, unknown>): Promise<void> {
    const response = await this.request(`${this.url}/rest/v1/whatsapp_webhook_events?message_id=eq.${encodeURIComponent(messageId)}`, {
      method: "PATCH",
      headers: { ...this.headers(), "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw await this.restError("update", response, "/rest/v1/whatsapp_webhook_events");
  }

  private async restError(operation: string, response: Response, resource: string): Promise<Error> {
    let code = "";
    let message = "";
    try {
      const body = await response.clone().json() as { code?: unknown; message?: unknown };
      code = typeof body.code === "string" ? body.code : "";
      message = typeof body.message === "string" ? body.message : "";
    } catch {
      // Some gateway failures return an empty/non-JSON body.
    }

    console.error("Supabase REST error", {
      operation,
      status: response.status,
      code: code || undefined,
      resource,
    });

    const suffix = code ? `, ${code}` : "";
    return new Error(`Supabase REST ${operation} failed (${response.status}${suffix})${message ? `: ${message.slice(0, 240)}` : ""}`);
  }
}

export function createWhatsAppEventStore(): WhatsAppEventStore {
  const fallback = new InMemoryWhatsAppEventStore();
  if (Deno.env.get("WHATSAPP_EVENT_STORE") === "memory") return fallback;
  return new SupabaseWhatsAppEventStore(fallback);
}
