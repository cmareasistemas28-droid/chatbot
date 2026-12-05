import type { ConversationContext, Intent } from "../types.ts";

export interface IncomingImage { id: string; }
interface PaymentResponse { intent: Intent; respuestaBot: string; }

export const PAYMENT_VERIFICATION_NOTICE = "⚠️ *Importante:* Después de enviar tu captura de pago y tu DNI o RUC, la verificación puede tardar unos minutos.";
const verifiedMessage = "✅ Se ha verificado tu pago correctamente.";
export const PAYMENT_ACCOUNTS = {
  yapePlin: "99999999",
  holder: "Ciber Max",
  bcp: "123423423412",
  interbank: "123234231",
};

export function paymentMethodsInfo(): string {
  return `💳 *Medios de pago disponibles:*\n\n📱 *Yape y Plin:* ${PAYMENT_ACCOUNTS.yapePlin}\n\n👤 *Titular banco:* ${PAYMENT_ACCOUNTS.holder}\n\n🏦 *BCP:* ${PAYMENT_ACCOUNTS.bcp}\n🏦 *Interbank:* ${PAYMENT_ACCOUNTS.interbank}`;
}

function isVerified(context: ConversationContext): boolean {
  return context.payment?.status === "verified" && Boolean(context.payment.imageId && context.payment.document);
}

export function deliveryAddressPrompt(): string {
  return "🛵 Para calcular el costo de envío por delivery, indica tu dirección completa.\n\n📍 Departamento / Provincia / Distrito / Dirección y referencia.\nEjemplo: Junín / Huancayo / Chilca / Huancavelica y 9 de Diciembre.\n\nP. Volver al listado de productos";
}

function deliveryPaymentInstructions(context: ConversationContext): string {
  const quote = context.delivery!;
  const soles = (value: number) => `S/ ${value.toFixed(2)}`;
  return `🛍️ *Producto:* ${context.selectedProduct?.name}\n💵 *Precio del producto (incluye IGV):* ${soles(quote.productTotal)}\n🛵 *Costo de envío:* ${soles(quote.shippingCost)}\n💰 *Total a pagar (incluye IGV):* 👉 *${soles(quote.total)}* 👈\n\n\n📍 Dirección de entrega: ${quote.address}\n\n💳 *PAGUE POR ESTOS MEDIOS:*\n\n📱 Yape y Plin: ${PAYMENT_ACCOUNTS.yapePlin}\n👤 Titular banco: ${PAYMENT_ACCOUNTS.holder}\n🏦 BCP: ${PAYMENT_ACCOUNTS.bcp}\n🏦 Interbank: ${PAYMENT_ACCOUNTS.interbank}\n\n📸 Una vez realizado el pago, envía la captura y escribe tu DNI o RUC.\n\n${PAYMENT_VERIFICATION_NOTICE}\n\nP. Volver al listado de productos`;
}

function receiptMenu(context: ConversationContext): string {
  // Texto de recepción solicitado. No concede aprobación ni modifica payment.status.
  const status = `📩 Recibimos tu captura de pago y tu DNI o RUC.\n${verifiedMessage}`;
  const invoice = hasRuc(context) ? "\n2. Factura" : "";
  return `${status}\n\n🧾 ¿Qué tipo de comprobante deseas recibir?\n\n1. Boleta de venta${invoice}\n\nN. Ir al menú principal`;
}

function hasRuc(context: ConversationContext): boolean {
  return /^\d{11}$/.test(context.payment?.document ?? "");
}

function documentNumber(message: string): string | undefined {
  const match = message.match(/(?:^|\D)(\d{11}|\d{8})(?!\d)/);
  return match?.[1];
}

function summary(context: ConversationContext): string {
  const boleta = context.payment?.receiptType === "boleta";
  const pickupReminder = context.deliveryMethod === "delivery" ? "" : `\n\n${boleta ? "🪪 TRAER SU DNI PARA LA ENTREGA DEL PRODUCTO" : "🪪 Conserva tus datos de RUC para la entrega del producto."}`;
  const status = isVerified(context) ? `\n\n${verifiedMessage}` : "";
  return `🛍️ ¡Gracias por tu compra en Ciber Max! 💚${status}\n\n🧾 Elegiste ${boleta ? "boleta de venta" : "factura"}.${pickupReminder}\n\n🧾 ${boleta ? "Boleta" : "Factura"}: enlace pendiente de emisión.\n\n🌐 Tienda web: enlace pendiente de configurar.\n🎁 Por tu registro y tu primera compra, 5% de descuento.\n\n📸 Instagram: https://www.instagram.com/tiendacibermax/\n📘 Facebook: https://www.facebook.com/tiendascibermax\n🎵 TikTok: https://www.tiktok.com/@cm.tiendadigital\n\n1. Rastreo de este pedido\n\nN. Ir al menú principal`;
}

function purchaseTracking(context: ConversationContext): string {
  const delivery = context.deliveryMethod === "delivery";
  const amount = delivery ? context.delivery?.total : context.selectedProduct?.price;
  const total = amount !== undefined && String(amount).trim() && Number.isFinite(Number(amount)) && Number(amount) >= 0
    ? `S/ ${Number(amount).toFixed(2)}` : "Por confirmar";
  const method = delivery ? "🛵 Delivery" : context.deliveryMethod === "pickup"
    ? "🏬 Recojo en tienda" : "Por confirmar";
  const address = delivery && context.delivery?.address ? `\n📍 Dirección: ${context.delivery.address}` : "";
  // El cierre guarda la solicitud, pero no recibe todavía preparación/despacho de Laravel.
  // No reutilizar un pedido consultado anteriormente ni darlo por pagado al recibir la imagen.
  return `📦 *Rastreo de esta compra*\n\n🛍️ Producto: ${context.selectedProduct?.name ?? "Por confirmar"}\n🚚 Método de entrega: ${method}${address}\n💰 Total: ${total}\n\n━━━━━━━━━━━━━━\n📋 *ESTADO DEL PEDIDO*\n\n⏳ *Pendiente de confirmación de la tienda*\n━━━━━━━━━━━━━━\n\nℹ️ La tienda confirmará la preparación y ${delivery ? "la entrega" : "el recojo"} de tu pedido.\n\nN. Ir al menú principal`;
}

/** La aprobación la registra un asesor en el servidor; mensajes del cliente no la conceden. */
export function handlePaymentFlow(context: ConversationContext, message: string, image?: IncomingImage): PaymentResponse | null {
  if (context.flow === "DELIVERY_ADDRESS") {
    if (image || message.trim().length < 8 || message.trim().length > 500 || !/\p{L}/u.test(message)) {
      return { intent: "DELIVERY_ADDRESS", respuestaBot: deliveryAddressPrompt() };
    }
    const rawPrice = context.selectedProduct?.price;
    const price = (typeof rawPrice === "number" || typeof rawPrice === "string") && String(rawPrice).trim() ? Number(rawPrice) : NaN;
    if (!context.selectedProduct || !Number.isFinite(price) || price < 0 || !Number.isSafeInteger(Math.round(price * 100) + 600)) {
      return { intent: "DELIVERY_ADDRESS", respuestaBot: "No pude obtener un precio válido del producto para calcular el total.\n\nP. Volver al listado de productos" };
    }
    const cents = Math.round(price * 100);
    context.delivery = { address: message.trim(), productTotal: cents / 100, shippingCost: 6, total: (cents + 600) / 100 };
    context.payment = { status: "pending_verification" };
    context.flow = "DELIVERY_PAYMENT";
    context.lastIntent = "DELIVERY_PAYMENT";
    return { intent: "DELIVERY_PAYMENT", respuestaBot: deliveryPaymentInstructions(context) };
  }
  if (context.flow === "PICKUP_PAYMENT" || context.flow === "DELIVERY_PAYMENT") {
    context.payment ??= { status: "pending_verification" };
    const document = documentNumber(message);
    const proofChanged = image?.id && image.id !== context.payment.imageId || document && document !== context.payment.document;
    if (proofChanged && context.payment.status === "verified") {
      context.payment.status = "pending_verification";
      delete context.payment.verifiedAt;
    }
    if (image?.id) context.payment.imageId = image.id;
    if (document) {
      context.payment.document = document;
      context.payment.documentType = document.length === 8 ? "DNI" : "RUC";
    }
    if (!context.payment.imageId || !context.payment.document) {
      const needed = !context.payment.imageId && !context.payment.document ? "la foto del pago y tu DNI (8 dígitos) o RUC (11 dígitos)"
        : !context.payment.imageId ? "la foto del pago" : "tu DNI (8 dígitos) o RUC (11 dígitos)";
      return { intent: context.flow, respuestaBot: `📸 Para continuar, envía ${needed}. Tu pago quedará pendiente de verificación.${context.deliveryMethod === "delivery" ? "\n\nP. Volver al listado de productos" : ""}` };
    }
    context.flow = "RECEIPT_TYPE";
    context.lastIntent = "RECEIPT_TYPE";
    return { intent: "RECEIPT_TYPE", respuestaBot: receiptMenu(context) };
  }
  if (context.flow === "RECEIPT_TYPE") {
    if (!["1", "2"].includes(message.trim())) return { intent: "RECEIPT_TYPE", respuestaBot: receiptMenu(context) };
    if (!context.payment?.imageId || !context.payment.document) {
      context.flow = context.deliveryMethod === "delivery" ? "DELIVERY_PAYMENT" : "PICKUP_PAYMENT";
      return handlePaymentFlow(context, message, image);
    }
    // También rechaza la opción escrita o un botón antiguo de factura si presentó DNI.
    if (message.trim() === "2" && !hasRuc(context)) {
      return { intent: "RECEIPT_TYPE", respuestaBot: `🪪 Con DNI puedes solicitar únicamente boleta de venta.\n\n${receiptMenu(context)}` };
    }
    context.payment.receiptType = message.trim() === "1" ? "boleta" : "factura";
    context.payment.receiptStatus = "pending_issuance";
    context.flow = "RECEIPT_COMPLETE";
    context.lastIntent = "RECEIPT_COMPLETE";
    return { intent: "RECEIPT_COMPLETE", respuestaBot: summary(context) };
  }
  if (context.flow === "INVOICE_DETAILS") {
    const document = documentNumber(message);
    if (!document || document.length !== 11) return { intent: "INVOICE_DETAILS", respuestaBot: `Escribe tu RUC de 11 dígitos para solicitar la factura. ${isVerified(context) ? verifiedMessage : "Tu pago sigue pendiente de verificación."}` };
    if (!context.payment) return null;
    context.payment.document = document;
    context.payment.documentType = "RUC";
    context.flow = "RECEIPT_COMPLETE";
    context.lastIntent = "RECEIPT_COMPLETE";
    return { intent: "RECEIPT_COMPLETE", respuestaBot: summary(context) };
  }
  if (context.flow === "RECEIPT_COMPLETE") {
    if (message.trim() === "1" && !image) {
      context.flow = "PURCHASE_TRACKING";
      context.lastIntent = "PURCHASE_TRACKING";
      return { intent: "PURCHASE_TRACKING", respuestaBot: purchaseTracking(context) };
    }
    return { intent: "RECEIPT_COMPLETE", respuestaBot: summary(context) };
  }
  if (context.flow === "PURCHASE_TRACKING") {
    if (message.trim() === "0" && !image) {
      context.flow = "RECEIPT_COMPLETE";
      context.lastIntent = "RECEIPT_COMPLETE";
      return { intent: "RECEIPT_COMPLETE", respuestaBot: summary(context) };
    }
    return { intent: "PURCHASE_TRACKING", respuestaBot: purchaseTracking(context) };
  }
  return null;
}
