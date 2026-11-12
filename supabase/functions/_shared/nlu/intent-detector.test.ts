import { assertEquals } from "jsr:@std/assert@1/equals";
import { detectIntent } from "./intent-detector.ts";

const categories = [
  { id: 1, name: "Audífonos" },
  { id: 2, name: "Cables de audio" },
];

const products = [
  { id: 1, name: "Cable HDMI", price: 59.9, stock: 4 },
];

Deno.test("reconoce variaciones para listar categorías", () => {
  assertEquals(detectIntent("Quiero categorías", categories, products).intent, "LIST_CATEGORIES");
  assertEquals(detectIntent("Listame las categorías", categories, products).intent, "LIST_CATEGORIES");
  assertEquals(detectIntent("Qué tipos de productos venden", categories, products).intent, "LIST_CATEGORIES");
});

Deno.test("reconoce categoría, precio y contexto de producto", () => {
  assertEquals(detectIntent("Quiero ver audífonos", categories, products).intent, "SEARCH_CATEGORY");
  assertEquals(detectIntent("Cuánto cuesta el cable HDMI", categories, products).intent, "CHECK_PRICE");
  assertEquals(detectIntent("Cuál es el más barato", categories, products).intent, "CHEAPEST_PRODUCT");
});
