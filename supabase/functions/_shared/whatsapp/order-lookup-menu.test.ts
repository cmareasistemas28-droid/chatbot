import { assert, assertEquals } from "jsr:@std/assert@1";
import { EcommerceApi } from "../api/ecommerce-api.ts";
import { ExampleOrderSource } from "../api/orders-api.ts";
import { ChatbotService } from "../conversation/chatbot-service.ts";
import { InMemoryContextStore } from "../conversation/context-store.ts";
import { orderLookupPrompt } from "../conversation/order-flow.ts";
import {
  createInteractiveMenu,
  type WhatsAppInteractive,
} from "./interactive-menu.ts";
import { createMetaSignature } from "./meta-webhook.ts";
import { handleWhatsAppPost } from "./whatsapp-handler.ts";
import { InMemoryWhatsAppEventStore } from "./whatsapp-event-store.ts";

Deno.test("consulta de pedidos muestra un botón de menú sin repetir la opción en el texto", () => {
  const demo =
    "🧪 DEMOSTRACIÓN: datos de ejemplo, no corresponden a pedidos reales.\n\n";
  for (
    const prefix of [
      demo,
      "",
      "No pude consultar los pedidos en este momento.\n\n",
    ]
  ) {
    const menu = createInteractiveMenu(
      "ORDER_SUPPORT",
      prefix + orderLookupPrompt,
    );
    assert(menu?.interactive.type === "button");
    assertEquals(menu.additionalInteractive, undefined);
    assert(menu.interactive.body.text.startsWith(prefix));
    assert(menu.interactive.body.text.includes("código de pedido o DNI"));
    assert(!menu.interactive.body.text.includes("0. "));
    assert(!menu.interactive.body.text.includes("Volver al menú principal"));
    assertEquals(
      menu.interactive.action.buttons.map((button) => button.reply),
      [
        { id: "cibermax:menu:0", title: "🏠 Ir a menú" },
      ],
    );
  }
});

Deno.test("pedidos firmados: código conserva tres botones y DNI ofrece ver pendientes en una lista", async () => {
  const contexts = new InMemoryContextStore();
  const sent: WhatsAppInteractive[] = [];
  const texts: string[] = [];
  const jobs: Promise<unknown>[] = [];
  const secret = "order-lookup-menu-test";
  const dependencies = {
    appSecret: secret,
    eventStore: new InMemoryWhatsAppEventStore(),
    chatbot: new ChatbotService(
      new EcommerceApi("https://api.test", 1000, () => {
        throw new Error("Consultar pedidos no debe consultar el catálogo");
      }),
      contexts,
      new ExampleOrderSource(),
    ),
    sender: {
      sendText: async (_to: string, body: string) => {
        texts.push(body);
      },
      sendInteractive: async (_to: string, menu: WhatsAppInteractive) => {
        sent.push(menu);
      },
    },
    waitUntil: (job: Promise<unknown>) => {
      jobs.push(job);
    },
  };
  async function deliver(message: Record<string, unknown>) {
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [{
        changes: [{
          field: "messages",
          value: {
            messages: [{ from: "51999999999", ...message }],
          },
        }],
      }],
    });
    const response = await handleWhatsAppPost(
      body,
      await createMetaSignature(body, secret),
      dependencies,
    );
    assertEquals(response.status, 200);
    await Promise.all(jobs);
    return response.json();
  }
  await deliver({ id: "hello", type: "text", text: { body: "Hola" } });
  await deliver({ id: "lookup", type: "text", text: { body: "2" } });
  const menu = sent[1];
  assert(menu.type === "button");
  assert(menu.body.text.includes("DEMOSTRACIÓN"));
  assertEquals(
    (await contexts.get("whatsapp:51999999999"))?.flow,
    "ORDER_SUPPORT",
  );
  const back = {
    id: "back",
    type: "interactive",
    interactive: {
      type: "button_reply",
      button_reply: menu.action.buttons[0].reply,
    },
  };
  await deliver(back);
  assertEquals((await contexts.get("whatsapp:51999999999"))?.flow, "MAIN_MENU");
  assert(sent.at(-1)?.body.text.includes("Bienvenido a la tienda (Ciber-Max)"));
  assertEquals(texts, []);
  const count = sent.length;
  assertEquals((await deliver(back)).duplicates, 1);
  assertEquals(sent.length, count);
  await deliver({ id: "lookup-again", type: "text", text: { body: "2" } });
  await deliver({ id: "code", type: "text", text: { body: "PED-000125" } });
  assertEquals(
    (await contexts.get("whatsapp:51999999999"))?.flow,
    "ORDER_DETAIL",
  );
  assert(sent.at(-1)?.body.text.includes("Pedido de ejemplo #PED-000125"));
  assertEquals(texts, []);
  const detail = sent.at(-1)!;
  assert(detail.type === "button");
  assertEquals(detail.action.buttons.map((button) => button.reply), [
    { id: "cibermax:menu:1", title: "⚠️ Reportar problema" },
    { id: "cibermax:menu:2", title: "👤 Hablar con asesor" },
    { id: "cibermax:menu:4", title: "🏠 Ir a menú" },
  ]);
  for (const removed of [
    "DEMOSTRACIÓN", "Hemos encontrado tu pedido", "Consultar otro pedido",
    "N. Volver", "1. Reportar", "2. Conversar", "4. Ir",
  ]) assert(!detail.body.text.includes(removed));
  for (const [index, flow] of [
    [0, "ORDER_PROBLEM"], [1, "ORDER_ADVISOR"], [2, "MAIN_MENU"],
  ] as const) {
    await deliver({
      id: `detail-action-${index}`,
      type: "interactive",
      interactive: {
        type: "button_reply",
        button_reply: detail.action.buttons[index].reply,
      },
    });
    assertEquals((await contexts.get("whatsapp:51999999999"))?.flow, flow);
    if (index < 2) {
      await deliver({
        id: `reopen-${index}`, type: "text", text: { body: "PED-000125" },
      });
      assertEquals((await contexts.get("whatsapp:51999999999"))?.flow, "ORDER_DETAIL");
    }
  }
  await deliver({ id: "dni-lookup", type: "text", text: { body: "2" } });
  await deliver({ id: "dni", type: "text", text: { body: "12345678" } });
  const dniMenu = sent.at(-1)!;
  assert(dniMenu.type === "list");
  assert(dniMenu.body.text.includes("Pedido de ejemplo #PED-000127"));
  assert(!dniMenu.body.text.includes("3. Ver otro pedido"));
  assertEquals(dniMenu.action.sections[0].rows, [
    { id: "cibermax:menu:1", title: "⚠️ Reportar problema" },
    { id: "cibermax:menu:2", title: "👤 Hablar con asesor" },
    { id: "cibermax:menu:3", title: "📦 Ver otro pedido" },
    { id: "cibermax:menu:4", title: "🏠 Ir a menú" },
  ]);
  const pendingAction = {
    id: "pending-list", type: "interactive",
    interactive: { type: "list_reply", list_reply: dniMenu.action.sections[0].rows[2] },
  };
  await deliver(pendingAction);
  const pending = sent.at(-1)!;
  assert(pending.type === "button");
  assert(pending.body.text.includes("Tus pedidos pendientes"));
  assert(!pending.body.text.includes("0. Ir al menú principal"));
  assertEquals(pending.action.buttons[0].reply, {
    id: "cibermax:menu:0", title: "🏠 Ir a menú",
  });
  assertEquals((await contexts.get("whatsapp:51999999999"))?.flow, "ORDER_LIST");
  const pendingCount = sent.length;
  assertEquals((await deliver(pendingAction)).duplicates, 1);
  assertEquals(sent.length, pendingCount);
  await deliver({ id: "choose-pending", type: "text", text: { body: "2" } });
  assertEquals((await contexts.get("whatsapp:51999999999"))?.orderContext?.selectedId, "example-126");
  const chosen = sent.at(-1)!;
  assert(chosen.type === "list");
  assert(chosen.body.text.includes("Pedido de ejemplo #PED-000126"));
  await deliver({
    id: "dni-main", type: "interactive",
    interactive: { type: "list_reply", list_reply: chosen.action.sections[0].rows[3] },
  });
  assertEquals((await contexts.get("whatsapp:51999999999"))?.flow, "MAIN_MENU");
  assertEquals(texts, []); // El reporte y la asesoría también ofrecen el botón de menú.
});

Deno.test("detalle largo conserva todos los datos y separa únicamente sus tres botones", () => {
  const detail = "📦 Pedido #PED-000125\n" + "Producto y descripción. ".repeat(60);
  const menu = createInteractiveMenu(
    "ORDER_DETAIL",
    detail + "\n\n1. Reportar un problema\n2. Conversar con un asesor\n4. Ir al menú principal",
  );
  assert(menu?.interactive.type === "button");
  assertEquals(menu.precedingText, detail.trim());
  assertEquals(menu.interactive.body.text, "¿Qué deseas hacer?");
  assertEquals(menu.interactive.action.buttons.length, 3);
  assertEquals(menu.additionalInteractive, undefined);
  for (const button of menu.interactive.action.buttons) {
    assert(button.reply.title.length <= 20);
  }
});
