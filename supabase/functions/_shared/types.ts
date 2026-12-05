export interface Product {
  id: string | number;
  slug?: string;
  sku?: string;
  barcode?: string;
  name: string;
  description?: string;
  brand?: string;
  price: number | string;
  stock: number | string;
  active?: boolean;
  categoryId?: string | number;
  categoryName?: string;
  imageUrl?: string;
  warrantyMonths?: number;
  unit?: string;
}

export interface Category {
  id: string | number;
  name: string;
  subcategories?: Category[];
  isLeaf?: boolean;
  slug?: string;
  description?: string;
  active?: boolean;
}

export type Intent =
  | "GREETING"
  | "ORDER_SUPPORT"
  | "ORDER_DETAIL"
  | "ORDER_LIST"
  | "ORDER_PROBLEM"
  | "ORDER_ADVISOR"
  | "CONTACT_ADVISOR"
  | "LIST_CATEGORIES"
  | "LIST_SUBCATEGORIES"
  | "LIST_CLASSES"
  | "LIST_SUBCLASSES"
  | "LIST_PRODUCTS"
  | "PRODUCT_DETAIL"
  | "DELIVERY_METHOD"
  | "PAYMENT_METHODS"
  | "DELIVERY_ADDRESS"
  | "DELIVERY_PAYMENT"
  | "PICKUP_PAYMENT"
  | "RECEIPT_TYPE"
  | "INVOICE_DETAILS"
  | "RECEIPT_COMPLETE"
  | "PURCHASE_TRACKING"
  | "SEARCH_CATEGORY"
  | "SEARCH_PRODUCT"
  | "CHECK_PRICE"
  | "CHECK_STOCK"
  | "CHEAPEST_PRODUCT"
  | "MOST_EXPENSIVE_PRODUCT"
  | "SHOW_MORE"
  | "UNKNOWN";

export interface DetectionResult {
  intent: Intent;
  confidence: number;
}

export interface ConversationContext {
  conversationId: string;
  lastIntent?: Intent;
  lastCategories?: Category[];
  flow?: "MAIN_MENU" | "CATALOG" | "CATEGORIES" | "CLASSES" | "SUBCLASSES" | "SUBCATEGORIES" | "PRODUCTS" | "PRODUCT_DETAIL" | "DELIVERY_METHOD" | "DELIVERY_ADDRESS" | "DELIVERY_PAYMENT" | "PICKUP_PAYMENT" | "RECEIPT_TYPE" | "INVOICE_DETAILS" | "RECEIPT_COMPLETE" | "PURCHASE_TRACKING" | "ORDER_SUPPORT" | "ORDER_DETAIL" | "ORDER_LIST" | "ORDER_PROBLEM" | "ORDER_ADVISOR" | "CONTACT_ADVISOR";
  orderContext?: { orders: CustomerOrder[]; selectedId?: string; example: boolean; lookupType?: "code" | "document"; };
  payment?: {
    imageId?: string;
    document?: string;
    documentType?: "DNI" | "RUC";
    status: "pending_verification" | "verified";
    verifiedAt?: string;
    receiptType?: "boleta" | "factura";
    receiptStatus?: "pending_issuance";
  };
  deliveryMethod?: "pickup" | "delivery";
  delivery?: { address: string; productTotal: number; shippingCost: number; total: number; };
  categoryPath?: Category[];
  supportRequest?: { kind: "order" | "advisor"; details?: string; status: "awaiting_details" | "recorded" };
  currentCategoryId?: string;
  currentCategoryName?: string;
  lastProducts: Product[];
  selectedProduct?: Product;
  listingOffset: number;
  catalogSearch?: { query: string; categoryId?: string | number; updatedAt: string };
  updatedAt: string;
}

export interface CustomerOrder {
  id: string;
  code: string;
  status: string;
  items: Array<{ name: string; quantity: number; subtotal: number; imageUrl?: string; }>;
  date: string;
  deliveryMethod: string;
  address?: string;
  shippingCost: number;
  total: number;
  paymentStatus: string;
}
