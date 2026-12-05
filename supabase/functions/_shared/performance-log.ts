type TimingStage =
  | "laravel.request"
  | "supabase.context.read"
  | "supabase.context.save"
  | "whatsapp.queue.enqueue"
  | "whatsapp.queue.claim"
  | "chatbot.respond"
  | "whatsapp.send"
  | "whatsapp.queue.complete";

/** Diagnóstico opcional: no registra mensajes, teléfonos, documentos ni credenciales. */
export async function timeOperation<T>(
  stage: TimingStage,
  operation: () => Promise<T>,
): Promise<T> {
  if (Deno.env.get("CHATBOT_TIMING_LOGS") !== "true") return operation();
  const start = performance.now();
  let ok = false;
  let status: number | undefined;
  try {
    const result = await operation();
    if (result instanceof Response) status = result.status;
    ok = result instanceof Response ? result.ok : true;
    return result;
  } finally {
    console.info("chatbot_timing", {
      stage,
      elapsed_ms: Math.round((performance.now() - start) * 100) / 100,
      ok,
      ...(status === undefined ? {} : { status }),
    });
  }
}
