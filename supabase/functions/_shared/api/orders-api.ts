import type { CustomerOrder } from "../types.ts";

export interface OrderSource {
  readonly example: boolean;
  lookup(query: string, conversationId: string): Promise<{ orders: CustomerOrder[]; selectedId?: string }>;
}

/** Datos de demostración autorizados. No utilizar como proveedor de pedidos reales. */
export class ExampleOrderSource implements OrderSource {
  readonly example = true;
  async lookup(query: string, _conversationId: string): Promise<{ orders: CustomerOrder[]; selectedId?: string }> {
    const orders: CustomerOrder[] = [
      { id:"example-125",code:"PED-000125",status:"En camino",items:[{name:"SSD WD Blue SN580 1 TB",quantity:2,subtotal:620}],
        date:"2026-11-07",deliveryMethod:"Delivery",address:"Av. Ferrocarril 1250, El Tambo",shippingCost:6,total:626,paymentStatus:"Pagado" },
      { id:"example-126",code:"PED-000126",status:"En camino",items:[{name:"Laptop Lenovo IdeaPad",quantity:1,subtotal:2494}],
        date:"2026-11-08",deliveryMethod:"Delivery",address:"Av. Ferrocarril 1250, El Tambo",shippingCost:6,total:2500,paymentStatus:"Pagado" },
      { id:"example-127",code:"PED-000127",status:"Pendiente de pago",items:[{name:"Teclado Logitech",quantity:1,subtotal:150}],
        date:"2026-11-09",deliveryMethod:"Recojo en tienda",shippingCost:0,total:150,paymentStatus:"Pendiente" },
    ];
    const selected = orders.find((order)=>order.code===query);
    if (!/^\d{8,9}$/.test(query) && !selected) return {orders:[]};
    const latest = orders.reduce((recent, order)=>order.date > recent.date ? order : recent);
    return {orders,selectedId:selected?.id ?? latest.id};
  }
}

class UnconfiguredOrderSource implements OrderSource {
  readonly example = false;
  async lookup(): Promise<never> { throw new Error("Order source is not configured"); }
}

export function createOrderSource(): OrderSource {
  // El usuario solicitó pedidos de ejemplo mientras no exista una API de pedidos.
  // No depender de que el proceso que sirve la función haya recargado el .env.
  const mode = Deno.env.get("ORDER_LOOKUP_MODE")?.trim().toLowerCase() || "demo";
  return mode === "demo" ? new ExampleOrderSource() : new UnconfiguredOrderSource();
}
