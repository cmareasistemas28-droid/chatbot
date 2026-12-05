/** Presentación nativa de WhatsApp; los identificadores conservan los comandos del chatbot. */
export type WhatsAppInteractive =
  | {
    type: "button";
    body: { text: string };
    action: {
      buttons: Array<{ type: "reply"; reply: { id: string; title: string } }>;
    };
  }
  | {
    type: "list";
    body: { text: string };
    action: {
      button: string;
      sections: Array<
        { rows: Array<{ id: string; title: string; description?: string }> }
      >;
    };
  };

const ID_PREFIX = "cibermax:menu:";
// Los botones admiten 20 caracteres; las filas de lista, 24.
const MAIN_MENU_TITLE = "🏠 Ir a menú";

export function interactiveCommand(id: unknown): string {
  if (typeof id !== "string" || !id.startsWith(ID_PREFIX)) return "";
  const command = id.slice(ID_PREFIX.length);
  return /^(?:[0-9]{1,3}|[MNPC])$/.test(command) ? command : "";
}

const productTitles: Record<string, string> = {
  "1": "🛒 Comprar ahora",
  "2": "👤 Comprar con asesor",
  "3": "📋 Lista de productos",
  "4": "↩️ Volver a subclases",
  "5": "🌐 Comprar en la web",
  "N": "🏠 Ir al menú principal",
};

export function createInteractiveMenu(
  intent: string,
  text: string,
): ReturnType<typeof createSpecificMenu> {
  const specific = createSpecificMenu(intent, text);
  if (specific) return specific;

  // Cubre cualquier respuesta con regreso al menú, incluidos RUC, errores y soporte.
  const menuPattern = /^([04N])\.\s*(?:Ir|Volver|Regresar) (?:al|a) men[uú](?: principal)?\.?\r?$/gmi;
  const options = [...text.matchAll(menuPattern)];
  if (!options.length) return undefined;
  const command = (options.find((option) => option[1].toUpperCase() === "N") ?? options[0])[1].toUpperCase();
  const body = text.replace(menuPattern, "").replace(/\n{3,}/g, "\n\n").trim();
  return {
    precedingText: body.length > 1024 ? body : undefined,
    interactive: {
      type: "button",
      body: { text: body && body.length <= 1024 ? body : "Elige una opción para continuar." },
      action: { buttons: [{
        type: "reply",
        reply: { id: ID_PREFIX + command, title: MAIN_MENU_TITLE },
      }] },
    },
  };
}

function createSpecificMenu(
  intent: string,
  text: string,
): {
  precedingText?: string;
  interactive: WhatsAppInteractive;
  additionalInteractive?: WhatsAppInteractive[];
} | undefined {
  if (intent === "RECEIPT_COMPLETE") {
    const optionPattern = /^([1N])\. (?:Rastreo de este pedido|Ir al menú principal)\r?$/gm;
    const commands = [...text.matchAll(optionPattern)].map((match) => match[1]);
    if (commands.join(",") === "1,N") {
      const body = text.replace(optionPattern, "").replace(/\n{3,}/g, "\n\n").trim();
      return {
        precedingText: body.length > 1024 ? body : undefined,
        interactive: {
          type: "button",
          body: { text: body.length <= 1024 ? body : "📦 Elige una opción para continuar." },
          action: { buttons: [
            { type: "reply", reply: { id: ID_PREFIX + "1", title: "📦 Rastrear pedido" } },
            { type: "reply", reply: { id: ID_PREFIX + "N", title: MAIN_MENU_TITLE } },
          ] },
        },
      };
    }
  }
  if (intent === "DELIVERY_ADDRESS" || intent === "DELIVERY_PAYMENT") {
    const navigationPattern = /^([PN])\. (?:Volver al listado de productos|(?:Volver|Ir) al menú principal)\r?$/gm;
    const commands = [...text.matchAll(navigationPattern)].map((match) => match[1]);
    if (commands.join(",") !== "P,N") return undefined;
    // Conserva el espacio adicional que destaca el total en las instrucciones de pago.
    const body = text.replace(navigationPattern, "").replace(
      /\n{3,}/g, intent === "DELIVERY_PAYMENT" ? "\n\n\n" : "\n\n",
    ).trim();
    return {
      precedingText: body.length > 1024 ? body : undefined,
      interactive: {
        type: "button",
        body: { text: body.length <= 1024 ? body : intent === "DELIVERY_ADDRESS"
          ? "📍 Indica tu dirección completa para calcular el envío."
          : "📸 Envía la captura de pago y tu DNI o RUC para continuar." },
        action: { buttons: [
          { type: "reply", reply: { id: ID_PREFIX + "P", title: "📋 Ver productos" } },
          { type: "reply", reply: { id: ID_PREFIX + "N", title: MAIN_MENU_TITLE } },
        ] },
      },
    };
  }
  if (intent === "ORDER_DETAIL") {
    const optionPattern = /^([1234])\. (Reportar un problema|Conversar con un asesor|Ver otro pedido|Ir al menú principal)\r?$/gm;
    const commands = [...text.matchAll(optionPattern)].map((match) => match[1]);
    if (!["1,2,4", "1,2,3,4"].includes(commands.join(","))) return undefined;
    const body = text.replace(optionPattern, "").replace(/\n{3,}/g, "\n\n")
      .trim();
    const titles: Record<string, string> = {
      "1": "⚠️ Reportar problema",
      "2": "👤 Hablar con asesor",
      "3": "📦 Ver otro pedido",
      "4": MAIN_MENU_TITLE,
    };
    return {
      precedingText: body.length > 1024 ? body : undefined,
      interactive: commands.length === 4 ? {
        type: "list",
        body: { text: body.length <= 1024 ? body : "¿Qué deseas hacer?" },
        action: {
          button: "📦 Opciones pedido",
          sections: [{ rows: commands.map((command) => ({
            id: ID_PREFIX + command, title: titles[command],
          })) }],
        },
      } : {
        type: "button",
        body: { text: body.length <= 1024 ? body : "¿Qué deseas hacer?" },
        action: {
          buttons: commands.map((command) => ({
            type: "reply",
            reply: { id: ID_PREFIX + command, title: titles[command] },
          })),
        },
      },
    };
  }
  if (
    intent === "PICKUP_PAYMENT" || intent === "RECEIPT_COMPLETE" ||
    intent === "ORDER_SUPPORT" || intent === "ORDER_LIST" ||
    intent === "SEARCH_PRODUCT"
  ) {
    const command = intent === "ORDER_SUPPORT" || intent === "ORDER_LIST" ? "0" : "N";
    const menuPattern = command === "0"
      ? /^0\. (?:Ir|Volver) al menú principal\r?$/gm
      : /^N\. (?:Ir|Volver) al menú principal\r?$/gm;
    if ([...text.matchAll(menuPattern)].length !== 1) return undefined;
    const body = text.replace(menuPattern, "").replace(
      /\n{3,}/g, intent === "PICKUP_PAYMENT" ? "\n\n\n" : "\n\n",
    )
      .trim();
    return {
      precedingText: body.length > 1024 ? body : undefined,
      interactive: {
        type: "button",
        body: {
          text: body.length <= 1024
            ? body
            : intent === "ORDER_SUPPORT"
            ? "📦 Ingresa tu código de pedido o DNI."
            : intent === "ORDER_LIST"
            ? "📦 Elige el número de un pedido."
            : intent === "SEARCH_PRODUCT"
            ? "🔎 Prueba otra búsqueda o regresa al menú principal."
            : "📸 Envía la captura de pago y tu DNI o RUC para continuar.",
        },
        action: {
          buttons: [{
            type: "reply",
            reply: {
              id: ID_PREFIX + command,
              title: MAIN_MENU_TITLE,
            },
          }],
        },
      },
    };
  }
  if (intent === "DELIVERY_METHOD" || intent === "RECEIPT_TYPE") {
    const optionPattern = /^([12N])\. .+\r?$/gm;
    const commands = [...text.matchAll(optionPattern)].map((match) => match[1]);
    if (commands.join(",") !== "1,2,N" &&
      !(intent === "RECEIPT_TYPE" && commands.join(",") === "1,N")) return undefined;
    const body = text.replace(optionPattern, "").replace(/\n{3,}/g, "\n\n")
      .trim();
    const optionTitles: Record<string, string> = intent === "RECEIPT_TYPE"
      ? {
        "1": "🧾 Boleta de venta",
        "2": "🧾 Factura",
        "N": MAIN_MENU_TITLE,
      }
      : {
        "1": "🏬 Recojo en tienda",
        "2": "🛵 Delivery",
        "N": MAIN_MENU_TITLE,
      };
    return {
      precedingText: body.length > 1024 ? body : undefined,
      interactive: {
        type: "button",
        body: {
          text: body.length <= 1024
            ? body
            : intent === "RECEIPT_TYPE"
            ? "🧾 ¿Qué tipo de comprobante deseas recibir?"
            : "🚚 ¿Qué método de entrega prefieres?",
        },
        action: {
          buttons: commands.map((command) => ({
            type: "reply",
            reply: { id: ID_PREFIX + command, title: optionTitles[command] },
          })),
        },
      },
    };
  }
  if (intent === "LIST_PRODUCTS" || intent === "SHOW_MORE") {
    const navigationPattern =
      /^([MN0])\. (Ver más productos|Ir al menú principal|Volver a subclases)\r?$/gm;
    const navigation = [...text.matchAll(navigationPattern)]
      .map((match) => ({ command: match[1], title: match[2] }));
    if (navigation.map((option) => option.command).join(",") === "M,N,0") {
      const titles: Record<string, string> = {
        "M": "➕ Ver más productos",
        "N": MAIN_MENU_TITLE,
        "0": "↩️ Ver subclases",
      };
      const body = text.replace(navigationPattern, "").replace(
        /\n{3,}/g,
        "\n\n",
      ).trim();
      return {
        precedingText: body.length > 1024 ? body : undefined,
        interactive: {
          type: "button",
          body: {
            text: body.length <= 1024
              ? body
              : "👉 Elige una opción del menú de productos.",
          },
          action: {
            buttons: navigation.map((option) => ({
              type: "reply",
              reply: { id: ID_PREFIX + option.command, title: titles[option.command] },
            })),
          },
        },
      };
    }
  }
  // Mantiene los listados del catálogo como texto y convierte solo la navegación en botones.
  const isCatalogListing = intent === "LIST_CATEGORIES"
    ? text.startsWith("📂 Estas son nuestras categorías disponibles:")
    : intent === "LIST_SUBCATEGORIES" &&
      /^💻 (?:Clases|Subclases) de /m.test(text);
  const navigationPattern =
    /^([0N])\. (Regresar al menú|Regresar a categorías|Regresar a clases)\r?$/gm;
  const navigation = [...text.matchAll(navigationPattern)]
    .map((match) => ({ command: match[1], title: match[2] }));
  if (
    isCatalogListing && navigation.map((option) => option.command).join(",") ===
      (intent === "LIST_CATEGORIES" ? "0" : "0,N")
  ) {
    // La navegación aparece únicamente en los botones, sin duplicarse en el texto.
    const body = text.replace(navigationPattern, "")
      .replace(/\n{3,}/g, "\n\n").trim();
    return {
      precedingText: body.length > 1024 ? body : undefined,
      interactive: {
        type: "button",
        body: { text: body.length > 1024 ? "👉 Elige un número." : body },
        action: {
          buttons: navigation.map((option) => ({
            type: "reply",
            reply: {
              id: ID_PREFIX + option.command,
              title: option.title === "Regresar a categorías"
                ? "↩️ Ir a categorías"
                : option.title === "Regresar a clases"
                ? "↩️ Regresar a clases"
                : "🏠 Regresar al menú",
            },
          })),
        },
      },
    };
  }
  // Adapta el menú principal y las acciones del producto; los demás mensajes conservan su presentación.
  if (intent !== "GREETING" && intent !== "PRODUCT_DETAIL") return undefined;
  const marker = "¿Qué deseas hacer?";
  const menuStart = intent === "PRODUCT_DETAIL" ? text.lastIndexOf(marker) : 0;
  if (menuStart < 0) return undefined;
  const prefix = text.slice(0, menuStart);
  const menu = text.slice(menuStart);
  const options = [...menu.matchAll(/^([0-9]{1,3}|[MNP])\.\s+(.+)$/gm)]
    .map((match) => ({ command: match[1], label: match[2].trim() }));
  if (
    !options.length || options.length > 10 ||
    new Set(options.map((option) => option.command)).size !== options.length ||
    options.some((option) => option.label.length > 72)
  ) return undefined;
  if (
    intent === "GREETING" &&
    options.map((option) => option.command).join(",") !== "1,2,3"
  ) return undefined;

  // Conserva el texto original completo. Los botones directos usan el número
  // y su emoji porque los nombres originales exceden los 20 caracteres de Meta.
  if (intent === "GREETING") {
    const icons: Record<string, string> = { "1": "🛒", "2": "📦", "3": "👤" };
    return {
      precedingText: text.length > 1024 ? text : undefined,
      interactive: {
        type: "button",
        body: {
          text: text.length > 1024
            ? "Elige una opción del menú principal."
            : text,
        },
        action: {
          buttons: options.map((option) => ({
            type: "reply",
            reply: { id: ID_PREFIX + option.command, title: `${icons[option.command]} ${option.command}` },
          })),
        },
      },
    };
  }

  const titles = productTitles;
  const body = (prefix + menu.replace(/^([0-9]{1,3}|[MNP])\.\s+.+\r?\n?/gm, ""))
    .replace(/\n{3,}/g, "\n\n").trim();
  const hasPurchaseAction = options.some((option) =>
    option.command === "1" && option.label === "Comprar ahora"
  );
  const purchasePrompt =
    "👉 Abre *📋 Más opciones* para elegir cómo comprar o continuar.";
  const prompt = hasPurchaseAction ? purchasePrompt : marker;
  const details = body.endsWith(marker)
    ? body.slice(0, -marker.length).trim()
    : body;
  const advisorHours = options.find((option) => option.command === "2")?.label
    .match(/atención\s+(.+)$/i)?.[1];
  const detailsWithHours = advisorHours
    ? `${details}\n\n👤 *Atención con asesor:* ${advisorHours}`.trim()
    : details;
  const formattedBody = hasPurchaseAction
    ? `${detailsWithHours}\n\n${prompt}`.trim()
    : body;
  // Meta limita el cuerpo interactivo a 1024 caracteres; el detalle se conserva íntegro.
  const precedingText = formattedBody.length > 1024
    ? hasPurchaseAction ? detailsWithHours : body
    : undefined;
  const interactiveBody = { text: precedingText ? prompt : formattedBody };
  const title = (command: string, label: string) =>
    titles[command] ?? `👉 ${label.replace(/\.$/, "")}`;
  const buttonTitles = options.map((option) =>
    title(option.command, option.label)
  );
  if (buttonTitles.some((label) => label.length > 24)) return undefined;
  return {
    precedingText,
    interactive: {
      type: "list",
      body: interactiveBody,
      action: {
        button: "📋 Más opciones",
        sections: [{ rows: options.map((option, index) => ({
          id: ID_PREFIX + option.command, title: buttonTitles[index],
        })) }],
      },
    },
  };
}
