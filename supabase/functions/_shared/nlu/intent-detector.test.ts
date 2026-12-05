import { assertEquals } from "jsr:@std/assert@1/equals";
import { detectIntent } from "./intent-detector.ts";

const categories = [
  { id: 1, name: "Audífonos" },
  { id: 2, name: "Cables de audio" },
];

const products = [
  { id: 1, name: "Cable HDMI", price: 59.9, stock: 4 },
];

Deno.test("preguntas sobre cómo pagar reconocen variantes, signos y errores leves", () => {
  for (
    const message of [
      "metodos de pago",
      "¿Qué métodos de pago aceptan?",
      "cuales son sus medios de pagos",
      "formas de pago",
      "como puedo pagar",
      "COMO LES PUEDO HACER EL PAGO!!!",
      "me puedes decir de qué manera puedo pagar mi compra",
      "que opciones tengo para pagar",
      "donde deposito",
      "a que cuenta transfiero",
      "numero de cuenta",
      "pasame los datos bancarios",
      "tienen yape",
      "aceptan plin",
      "puedo pagar con BCP",
      "reciben interbank",
      "a que numero yapeo",
      "yape",
      "pago",
      "quiero pagar",
      "necesito pagar",
      "quiero pagar con transferencia",
      "aceptan tarjeta de credito",
      "metdos de pago",
      "como puedo pagra",
      "aceptna yape",
      "Hola buenas quisiera saber sus formas de pago",
    ]
  ) assertEquals(detectIntent(message).intent, "PAYMENT_METHODS", message);
});

Deno.test("preguntas de productos, precios y afirmaciones de pago no se confunden con medios de pago", () => {
  for (
    const message of [
      "quiero una tarjeta de video",
      "tienes impresoras",
      "cuanto cuesta la impresora",
      "ya pague por yape",
      "pago verificado",
      "envio mi captura de pago",
      "DNI 12345678",
      "a que numero llamo para hablar con un asesor",
      "mi pedido sigue pendiente de pago",
    ]
  ) {
    assertEquals(
      detectIntent(message).intent === "PAYMENT_METHODS",
      false,
      message,
    );
  }
});

Deno.test("variaciones y errores de escritura detectan categorías, clases y subclases", () => {
  for (
    const message of [
      "Categorías",
      "Quiero ver las categorías",
      "Lístame las categorías",
      "Muéstrame las categorías",
      "Qué categorías tienen",
      "Qué tipos de productos ofrecen",
      "Deseo consultar sus categorías",
      "listame las catgorias",
    ]
  ) assertEquals(detectIntent(message).intent, "LIST_CATEGORIES", message);
  for (
    const message of [
      "Muéstrame las clases",
      "Qué clases tiene esta categoría",
      "Quiero ver sus clases",
      "Qué opciones hay dentro de esta categoría",
    ]
  ) assertEquals(detectIntent(message).intent, "LIST_CLASSES", message);
  for (
    const message of [
      "Quiero ver las subclases",
      "Qué subclases tienen",
      "Muéstrame las subclases",
      "Qué opciones hay dentro de esta clase",
    ]
  ) assertEquals(detectIntent(message).intent, "LIST_SUBCLASSES", message);
});

Deno.test("saludos con consultas, deseos y capacidades no se confunden con el menú", () => {
  for (
    const message of [
      "Hola, quiero un SSD",
      "Deseo un SSD",
      "Estoy buscando SSD",
      "Venden SSD",
      "tienes ssd",
      "¿Tienes SSD?",
      "TIENES, SSD.",
      "Muéstrame los SSD",
      "NV2",
      "Tienen de 2TB",
    ]
  ) assertEquals(detectIntent(message).intent, "SEARCH_PRODUCT", message);
  assertEquals(detectIntent("Muéstrame más").intent, "SHOW_MORE");
  assertEquals(detectIntent("Tienen otro").intent, "SHOW_MORE");
  assertEquals(detectIntent("precio del NV2").intent, "CHECK_PRICE");
  assertEquals(detectIntent("disponibilidad del NV2").intent, "CHECK_STOCK");
});

Deno.test("reconoce variaciones para listar categorías", () => {
  assertEquals(
    detectIntent("Quiero categorías", categories, products).intent,
    "LIST_CATEGORIES",
  );
  assertEquals(
    detectIntent("Listame las categorías", categories, products).intent,
    "LIST_CATEGORIES",
  );
  assertEquals(
    detectIntent("Qué tipos de productos venden", categories, products).intent,
    "LIST_CATEGORIES",
  );
});

Deno.test("reconoce categoría, precio y contexto de producto", () => {
  assertEquals(
    detectIntent("Quiero ver audífonos", categories, products).intent,
    "SEARCH_CATEGORY",
  );
  assertEquals(
    detectIntent("Cuánto cuesta el cable HDMI", categories, products).intent,
    "CHECK_PRICE",
  );
  assertEquals(
    detectIntent("Cuál es el más barato", categories, products).intent,
    "CHEAPEST_PRODUCT",
  );
});

Deno.test("no confunde palabras que contienen hola con saludos", () => {
  assertEquals(detectIntent("chocolate").intent, "UNKNOWN");
  assertEquals(detectIntent("¡HOLA!").intent, "GREETING");
});

Deno.test("reconoce la etiqueta del menú de exploración como listado de categorías", () => {
  for (
    const message of [
      "1. Explorar productos y comprar",
      "Explorar productos y comprar.",
      "EXPLORAR PRODUCTOS Y COMPRAR",
    ]
  ) {
    assertEquals(detectIntent(message).intent, "LIST_CATEGORIES");
  }
});
