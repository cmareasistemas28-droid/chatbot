export function getSupabaseUrl(): string {
  return (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
}

function readDefaultJsonKey(name: string): string {
  const raw = Deno.env.get(name);
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const defaultKey = parsed.default;
    if (typeof defaultKey === "string") return defaultKey;
    const firstKey = Object.values(parsed).find((value) => typeof value === "string");
    return typeof firstKey === "string" ? firstKey : "";
  } catch {
    return "";
  }
}

/**
 * Returns a server-only key. The publishable/anon key is deliberately excluded:
 * webhook queue writes are backend operations and must not depend on client RLS.
 */
export function getSupabaseServerKey(): string {
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
    readDefaultJsonKey("SUPABASE_SECRET_KEYS");
}
