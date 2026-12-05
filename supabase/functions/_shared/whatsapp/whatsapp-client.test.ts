import { assert } from "jsr:@std/assert@1/assert";
import { assertEquals } from "jsr:@std/assert@1/equals";
import { assertRejects } from "jsr:@std/assert@1/rejects";
import { createInteractiveMenu } from "./interactive-menu.ts";
import { WhatsAppCloudClient } from "./whatsapp-client.ts";

Deno.test("cliente envía botones y listas oficiales sin cambiar el envío de texto", async () => {
  const values = {
    WHATSAPP_ACCESS_TOKEN: "test-token",
    WHATSAPP_PHONE_NUMBER_ID: "test-phone",
    META_GRAPH_VERSION: "v23.0",
  };
  const previous = Object.fromEntries(
    Object.keys(values).map((name) => [name, Deno.env.get(name)]),
  );
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
  let fail = false;
  const request: typeof fetch = async (input, init) => {
    assertEquals(
      new Headers(init?.headers).get("Authorization"),
      "Bearer test-token",
    );
    requests.push({ url: String(input), body: JSON.parse(String(init?.body)) });
    return new Response("{}", { status: fail ? 400 : 200 });
  };
  let client: WhatsAppCloudClient;
  try {
    for (const [name, value] of Object.entries(values)) {
      Deno.env.set(name, value);
    }
    client = new WhatsAppCloudClient(request);
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) Deno.env.delete(name);
      else Deno.env.set(name, value);
    }
  }
  const button = createInteractiveMenu(
    "SEARCH_PRODUCT",
    "No encontré productos.\nN. Ir al menú principal",
  );
  const menu = createInteractiveMenu(
    "PRODUCT_DETAIL",
    "¿Qué deseas hacer?\n1. Comprar\n2. Asesor\n3. Productos\n4. Subclases\n5. Web\nN. Menú",
  );
  assert(button && menu);
  assertEquals(button.interactive.type, "button");
  assert(menu.interactive.type === "list");
  assertEquals(menu.interactive.action.button, "📋 Más opciones");
  assertEquals(menu.interactive.action.sections[0].rows.length, 6);
  assertEquals(menu.additionalInteractive, undefined);
  const productList = createInteractiveMenu(
    "LIST_PRODUCTS",
    "Productos disponibles\n\nM. Ver más productos\n\nN. Ir al menú principal\n\n0. Volver a subclases",
  );
  assert(productList?.interactive.type === "button");
  assertEquals(productList.interactive.action.buttons.length, 3);
  assertEquals(productList.additionalInteractive, undefined);
  const messages = [
    button.interactive,
    menu.interactive,
    ...(menu.additionalInteractive ?? []),
    productList.interactive,
  ];
  for (const message of messages) {
    await client.sendInteractive("51999999999", message);
  }
  await client.sendText("51999999999", "Mensaje original");
  for (
    const [index, interactive] of messages
      .entries()
  ) {
    assertEquals(requests[index], {
      url: "https://graph.facebook.com/v23.0/test-phone/messages",
      body: {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: "51999999999",
        type: "interactive",
        interactive,
      },
    });
  }
  assertEquals(requests[messages.length].body.type, "text");
  assertEquals(requests[messages.length].body.text, {
    preview_url: false,
    body: "Mensaje original",
  });
  fail = true;
  await assertRejects(
    () => client.sendInteractive("51999999999", button.interactive),
    Error,
    "WhatsApp Cloud API 400",
  );
});
