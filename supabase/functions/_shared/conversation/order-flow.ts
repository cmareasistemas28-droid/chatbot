import type { ConversationContext, CustomerOrder, Intent } from "../types.ts";
import type { OrderSource } from "../api/orders-api.ts";

export interface OrderResponse { intent: Intent; respuestaBot: string; mainMenu?: boolean; }
export const orderLookupPrompt = "📦 ¡Vamos a consultar tu pedido!\n\n🔎 Ingresa tu código de pedido o DNI:\n\n📝 Código de pedido, por ejemplo: PED-000125\n🪪 DNI: escribe solo los números, sin PED-.\n\n0. Ir al menú principal";
const demoNote = "🧪 DEMOSTRACIÓN: datos de ejemplo, no corresponden a pedidos reales.\n\n";
const money = (value: number) => `S/ ${value.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}`;

function detail(order: CustomerOrder, byDocument = false): string {
  const date = order.date.split("T")[0].split("-").reverse().join("/");
  const items = order.items.map((item)=>`${item.imageUrl ? `🖼️ Imagen: ${item.imageUrl}` : "🖼️ Imagen: no disponible en este ejemplo."}\n🛍️ ${item.name}\n📦 Cantidad: ${item.quantity} unidades\n💰 Precio: ${money(item.subtotal)}`).join("\n\n");
  return `📦 Pedido #${order.code}\n🚚 ${order.status}\n\n${items}\n\n📋 Información del pedido\n\n📅 Fecha: ${date}\n🚚 Método de entrega: ${order.deliveryMethod}${order.address ? `\n📍 Dirección: ${order.address}` : ""}\n🛵 Costo de envío: ${money(order.shippingCost)}\n🧮 Total: ${money(order.total)}\n💳 Estado del pago: ${order.paymentStatus}\n\n¿Qué deseas hacer?\n\n📞 Llamar al número: 999999999\n\n1. Reportar un problema\n2. Conversar con un asesor${byDocument ? "\n3. Ver otro pedido" : ""}\n4. Ir al menú principal`;
}

const pendingStatuses = new Set([
  "pendiente", "pendiente de pago", "en preparacion", "en proceso",
  "procesando", "confirmado", "en camino", "enviado", "en reparto",
]);

function pendingOrders(orders: CustomerOrder[]): CustomerOrder[] {
  return orders.filter((order) => pendingStatuses.has(
    order.status.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .trim().toLowerCase().replace(/\s+/g, " "),
  ));
}

function list(orders: CustomerOrder[], pending = false): string {
  if (!orders.length) return "📦 No tienes pedidos pendientes en esta consulta.\n\n0. Ir al menú principal";
  return `📦 Tus pedidos${pending ? " pendientes" : ""}:\n\n${orders.map((order,index)=>`${index+1}. Pedido ${order.code}\n🛍️ Producto: ${order.items.map((item)=>item.name).join(", ")}\n💰 Total: ${money(order.total)}\n🚚 Estado: ${order.status}`).join("\n\n")}\n\n0. Ir al menú principal\n\n👉 Elige el número de un pedido.`;
}

export async function handleOrderFlow(context: ConversationContext, message: string, source: OrderSource): Promise<OrderResponse | null> {
  if (!["ORDER_SUPPORT","ORDER_DETAIL","ORDER_LIST","ORDER_PROBLEM","ORDER_ADVISOR"].includes(context.flow ?? "")) return null;
  const query = message.trim().toUpperCase();
  const show = (intent: Intent, text: string): OrderResponse => {
    const example = context.orderContext?.example || source.example;
    return {
      intent,
      respuestaBot: example && intent === "ORDER_DETAIL"
        ? text.replace("📦 Pedido #", "📦 Pedido de ejemplo #")
        : (example ? demoNote : "") + text,
    };
  };
  if (query==="0" || context.flow==="ORDER_DETAIL" && query==="4") return { intent:"GREETING",respuestaBot:"",mainMenu:true };
  if (context.flow==="ORDER_SUPPORT") {
    const isCode = /^PED-\d{6}$/.test(query);
    const isDocument = source.example ? /^\d{8,9}$/.test(query) : /^\d{8}$/.test(query);
    if (!isCode && !isDocument) return show("ORDER_SUPPORT", "⚠️ Escribe un código como PED-000125 o tu DNI solo con números.\n\n"+orderLookupPrompt);
    try {
      const result = await source.lookup(query,context.conversationId);
      if (!result.orders.length) return show("ORDER_SUPPORT","🔎 No encontramos pedidos para esa consulta. Verifica el código o DNI e intenta nuevamente.\n\n"+orderLookupPrompt);
      const selected = isCode ? result.orders.find((order)=>order.code.toUpperCase()===query)
        : result.orders.reduce((latest, order)=>order.date > latest.date ? order : latest);
      if (!selected) return show("ORDER_SUPPORT","🔎 No encontramos ese código de pedido.\n\n"+orderLookupPrompt);
      context.orderContext = {...result,selectedId:selected.id,example:source.example,lookupType:isCode ? "code" : "document"};
      context.flow="ORDER_DETAIL";
      context.lastIntent="ORDER_DETAIL";
      return show("ORDER_DETAIL",detail(selected, isDocument));
    } catch {
      // No registrar el DNI, la dirección ni la respuesta del proveedor.
      console.error("No se pudo consultar el servicio de pedidos.");
      return show("ORDER_SUPPORT","No pude consultar los pedidos en este momento. El servicio de pedidos reales aún no está configurado o no está disponible.\n\n"+orderLookupPrompt);
    }
  }
  const orders = context.orderContext?.orders ?? [];
  const byDocument = context.orderContext?.lookupType === "document";
  const visibleOrders = byDocument ? pendingOrders(orders) : orders;
  const selected = orders.find((order)=>order.id===context.orderContext?.selectedId);
  if (!orders.length || !selected) {
    context.flow="ORDER_SUPPORT";
    context.orderContext=undefined;
    return show("ORDER_SUPPORT",orderLookupPrompt);
  }
  if (context.flow==="ORDER_LIST") {
    const index = /^\d+$/.test(query) ? Number(query)-1 : -1;
    if (!Number.isSafeInteger(index) || index<0 || index>=visibleOrders.length) return show("ORDER_LIST",list(visibleOrders, byDocument));
    context.orderContext!.selectedId=visibleOrders[index].id;
    context.flow="ORDER_DETAIL";
    context.lastIntent="ORDER_DETAIL";
    return show("ORDER_DETAIL",detail(visibleOrders[index], byDocument));
  }
  if (context.flow==="ORDER_PROBLEM" || context.flow==="ORDER_ADVISOR") {
    context.supportRequest={kind:"order",details:`${selected.code}: ${message.trim()}`,status:"recorded"};
    const advisor=context.flow==="ORDER_ADVISOR";
    context.flow="ORDER_DETAIL";
    context.lastIntent="ORDER_DETAIL";
    return show("ORDER_DETAIL",`${advisor ? "👤 Tu solicitud de asesoría" : "📝 Tu reporte del problema"} quedó registrado en esta conversación para ${selected.code}.\n\n${detail(selected, byDocument)}`);
  }
  if (query==="3") {
    context.flow="ORDER_LIST";
    context.lastIntent="ORDER_LIST";
    return show("ORDER_LIST",list(visibleOrders, byDocument));
  }
  if (query==="1" || query==="2") {
    context.flow=query==="1"?"ORDER_PROBLEM":"ORDER_ADVISOR";
    context.lastIntent=context.flow;
    return show(context.flow,query==="1" ? `📝 Cuéntanos qué problema tienes con el pedido ${selected.code}.\n\n0. Volver al menú principal`
      : `👤 Cuéntanos el motivo de tu consulta sobre ${selected.code}. Atención de asesores: 8 am a 9 pm.\n\n📞 999999999\n\n0. Volver al menú principal`);
  }
  return show("ORDER_DETAIL",detail(selected, byDocument));
}
