export interface Product {
  id: string | number;
  sku?: string;
  name: string;
  description?: string;
  brand?: string;
  price: number | string;
  stock: number | string;
  active?: boolean;
  categoryId?: string | number;
  categoryName?: string;
  imageUrl?: string;
}

export interface Category {
  id: string | number;
  name: string;
  slug?: string;
  description?: string;
  active?: boolean;
}

export type Intent =
  | "GREETING"
  | "LIST_CATEGORIES"
  | "LIST_PRODUCTS"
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
  currentCategoryId?: string;
  currentCategoryName?: string;
  lastProducts: Product[];
  selectedProduct?: Product;
  listingOffset: number;
  updatedAt: string;
}
