import { assert, assertEquals } from "jsr:@std/assert@1";
import { timeOperation } from "./performance-log.ts";

Deno.test("mediciones habilitadas conservan resultado/error y registran solo etapa, tiempo y estado", async () => {
  const previous = Deno.env.get("CHATBOT_TIMING_LOGS");
  const originalInfo = console.info;
  const logs: unknown[][] = [];
  Deno.env.set("CHATBOT_TIMING_LOGS", "true");
  console.info = (...args) => {
    logs.push(args);
  };
  try {
    const sensitive = {
      document: "12345678",
      phone: "51999999999",
      token: "private-test-token",
      text: "Mensaje privado",
    };
    assertEquals(
      await timeOperation("chatbot.respond", () => Promise.resolve(sensitive)),
      sensitive,
    );
    const response = Response.json(sensitive, { status: 503 });
    assertEquals(
      await timeOperation("laravel.request", () => Promise.resolve(response)),
      response,
    );
    const failure = new Error(JSON.stringify(sensitive));
    try {
      await timeOperation(
        "supabase.context.save",
        () => Promise.reject(failure),
      );
      throw new Error("La operación debe mantener el error original");
    } catch (error) {
      assertEquals(error, failure);
    }
    assertEquals(logs.length, 3);
    const metrics = logs.map((entry) => {
      assertEquals(entry[0], "chatbot_timing");
      return entry[1] as {
        stage: string;
        elapsed_ms: number;
        ok: boolean;
        status?: number;
      };
    });
    assertEquals(metrics.map((metric) => metric.stage), [
      "chatbot.respond",
      "laravel.request",
      "supabase.context.save",
    ]);
    assertEquals(metrics.map((metric) => metric.ok), [true, false, false]);
    assertEquals(metrics[1].status, 503);
    for (const metric of metrics) {
      assert(Number.isFinite(metric.elapsed_ms) && metric.elapsed_ms >= 0);
    }
    for (const value of Object.values(sensitive)) {
      assert(!JSON.stringify(logs).includes(value));
    }
  } finally {
    console.info = originalInfo;
    if (previous === undefined) Deno.env.delete("CHATBOT_TIMING_LOGS");
    else Deno.env.set("CHATBOT_TIMING_LOGS", previous);
  }
});

Deno.test("mediciones deshabilitadas no generan logs ni repiten la operación", async () => {
  const previous = Deno.env.get("CHATBOT_TIMING_LOGS");
  const originalInfo = console.info;
  let logs = 0;
  let calls = 0;
  Deno.env.delete("CHATBOT_TIMING_LOGS");
  console.info = () => {
    logs++;
  };
  try {
    const result = await timeOperation("whatsapp.send", () => {
      calls++;
      return Promise.resolve("ok");
    });
    assertEquals(result, "ok");
    assertEquals(calls, 1);
    assertEquals(logs, 0);
  } finally {
    console.info = originalInfo;
    if (previous === undefined) Deno.env.delete("CHATBOT_TIMING_LOGS");
    else Deno.env.set("CHATBOT_TIMING_LOGS", previous);
  }
});
