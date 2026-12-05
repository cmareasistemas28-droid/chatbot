import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  createInteractiveMenu,
  interactiveCommand,
} from "./interactive-menu.ts";

Deno.test("todos los mensajes con regreso al menú ofrecen un botón sin duplicar la opción textual", () => {
  const cases = [
    [
      "INVOICE_DETAILS",
      "Para solicitar tu factura, escribe tu RUC de 11 dígitos. Tu pago sigue pendiente de verificación.",
      "N",
    ],
    [
      "INVOICE_DETAILS",
      "Escribe tu RUC de 11 dígitos para solicitar la factura.",
      "N",
    ],
    ["UNKNOWN", "No estoy seguro de haber entendido.", "N"],
    [
      "ERROR",
      "No pude consultar la tienda en este momento. Inténtalo de nuevo.",
      "N",
    ],
    ["CHECK_PRICE", "Impresora: S/ 950.00", "N"],
    ["CHECK_STOCK", "Impresora: 3 unidades disponibles.", "N"],
    [
      "CONTACT_ADVISOR",
      "Cuéntame el motivo de tu consulta para un asesor.",
      "N",
    ],
    [
      "ORDER_PROBLEM",
      "Cuéntanos qué problema tienes con el pedido PED-000125.",
      "0",
    ],
    [
      "ORDER_ADVISOR",
      "Cuéntanos el motivo de tu consulta. Atención: 8 am a 9 pm.",
      "0",
    ],
    ["CUSTOM_RESPONSE", "Respuesta futura con los mismos controles.", "4"],
  ];
  for (const [intent, body, command] of cases) {
    const menu = createInteractiveMenu(
      intent,
      `${body}\n\n${command}. Volver al menú principal`,
    );
    assert(menu?.interactive.type === "button", intent);
    assertEquals(menu.interactive.body.text, body);
    assertEquals(menu.precedingText, undefined);
    assertEquals(menu.additionalInteractive, undefined);
    assertEquals(
      menu.interactive.action.buttons.map((button) => button.reply),
      [
        { id: `cibermax:menu:${command}`, title: "🏠 Ir a menú" },
      ],
    );
    assertEquals(
      interactiveCommand(menu.interactive.action.buttons[0].reply.id),
      command,
    );
  }
});

Deno.test("el regreso genérico conserva mensajes largos y no convierte otras opciones de navegación", () => {
  const body = "Información completa. ".repeat(70).trim();
  const menu = createInteractiveMenu(
    "UNKNOWN",
    `${body}\n\nN. Volver al menú principal`,
  );
  assert(menu?.interactive.type === "button");
  assertEquals(menu.precedingText, body);
  assert(
    menu.interactive.body.text.length > 0 &&
      menu.interactive.body.text.length <= 1024,
  );
  assertEquals(
    menu.interactive.action.buttons[0].reply.title,
    "🏠 Ir a menú",
  );
  assertEquals(
    createInteractiveMenu("UNKNOWN", "0. Volver a subclases"),
    undefined,
  );
  assertEquals(
    createInteractiveMenu("UNKNOWN", "Texto sin opciones."),
    undefined,
  );
  const onlyMenu = createInteractiveMenu("UNKNOWN", "N. Ir al menú principal");
  assert(onlyMenu?.interactive.body.text.trim());
});

Deno.test("el regreso genérico reúne opciones repetidas sin inventar comandos", () => {
  const menu = createInteractiveMenu(
    "UNKNOWN",
    "Información.\n0. Volver al menú principal\nN. Ir al menú principal",
  );
  assert(menu?.interactive.type === "button");
  assertEquals(menu.interactive.body.text, "Información.");
  assertEquals(menu.interactive.action.buttons.map((button) => button.reply), [
    { id: "cibermax:menu:N", title: "🏠 Ir a menú" },
  ]);
});
