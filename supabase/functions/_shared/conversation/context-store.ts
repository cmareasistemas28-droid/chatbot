import type { ConversationContext } from "../types.ts";
import { getSupabaseServerKey, getSupabaseUrl } from "../supabase-env.ts";
import { timeOperation } from "../performance-log.ts";

export interface ContextStore {
  get(conversationId: string): Promise<ConversationContext | null>;
  save(context: ConversationContext): Promise<void>;
}

function emptyContext(conversationId: string): ConversationContext {
  return { conversationId, lastProducts: [], listingOffset: 0, updatedAt: new Date().toISOString() };
}

export class InMemoryContextStore implements ContextStore {
  private readonly contexts = new Map<string, ConversationContext>();
  get(conversationId: string): Promise<ConversationContext | null> { return Promise.resolve(this.contexts.get(conversationId) ?? null); }
  save(context: ConversationContext): Promise<void> { this.contexts.set(context.conversationId, context); return Promise.resolve(); }
}

export class SupabaseContextStore implements ContextStore {
  constructor(private readonly fallback: InMemoryContextStore) {}

  private get url(): string { return getSupabaseUrl(); }
  private get key(): string { return getSupabaseServerKey(); }
  private get enabled(): boolean { return Boolean(this.url && this.key); }
  private headers(): HeadersInit { return { apikey: this.key, Authorization: `Bearer ${this.key}` }; }

  async get(conversationId: string): Promise<ConversationContext | null> {
    if (!this.enabled) return this.fallback.get(conversationId);
    try {
      return await timeOperation("supabase.context.read", async () => {
        const query = `${this.url}/rest/v1/conversation_context?conversation_id=eq.${encodeURIComponent(conversationId)}&select=state`;
        const response = await fetch(query, { headers: this.headers() });
        if (!response.ok) throw new Error(`Context GET ${response.status}`);
        const rows = await response.json() as Array<{ state: ConversationContext }>;
        return rows[0]?.state ?? null;
      });
    } catch (error) {
      console.warn("No se pudo leer la memoria persistente; se usará memoria local.", error);
      return this.fallback.get(conversationId);
    }
  }

  async save(context: ConversationContext): Promise<void> {
    await this.fallback.save(context);
    if (!this.enabled) return;
    try {
      await timeOperation("supabase.context.save", async () => {
        const response = await fetch(`${this.url}/rest/v1/conversation_context`, {
          method: "POST",
          headers: { ...this.headers(), "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
          body: JSON.stringify({
            conversation_id: context.conversationId,
            state: context,
            updated_at: context.updatedAt,
            expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          }),
        });
        if (!response.ok) throw new Error(`Context SAVE ${response.status}`);
      });
    } catch (error) {
      console.warn("No se pudo guardar la memoria persistente; se conservará memoria local.", error);
    }
  }
}

export function createContextStore(): ContextStore {
  const fallback = new InMemoryContextStore();
  return new SupabaseContextStore(fallback);
}

export function newContext(conversationId: string): ConversationContext { return emptyContext(conversationId); }
