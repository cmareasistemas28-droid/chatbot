import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  normalizeSearchText,
  normalizeText,
  tokenSimilarity,
} from "./normalizer.ts";
import {
  canonicalText,
  extractEntities,
  importantTerms,
  nameQueryTerms,
  productQueryTerms,
  searchProducts,
} from "./catalog-search.ts";
import type { Product } from "../types.ts";

Deno.test("tolerancia por sonido y alias con error de escritura, sin confundir palabras cortas", () => {
  assertEquals(tokenSimilarity("yave", "llave"), 0.65);
  assertEquals(tokenSimilarity("vocina", "bocina"), 0.65);
  assertEquals(tokenSimilarity("cola", "hola"), 0);
  assertEquals(nameQueryTerms("busco ratno"), ["mouse"]);
});

Deno.test("sinónimos del rubro se llevan al término del catálogo", () => {
  assertEquals(canonicalText("busco un raton inalambrico"), "busco un mouse inalambrico");
  assertEquals(canonicalText("tienen charger tipo C"), "tienen cargador tipo c");
  assertEquals(canonicalText("tarjeta madre AM5"), "placa madre am5");
  assert(nameQueryTerms("busco printer").includes("impresora"));
  assert(nameQueryTerms("busco un raton").includes("mouse"));
  assert(nameQueryTerms("Quiero un disco sólido").includes("solido"));
});

Deno.test("sinónimos de foco, cámara y adaptador wifi se llevan al término del catálogo", () => {
  assert(canonicalText("busco una bombilla LED").includes(" foco "));
  assertEquals(canonicalText("tienen ampolleta inteligente"), "tienen foco inteligente");
  assertEquals(canonicalText("quiero cctv para casa"), "quiero camara para casa");
  assertEquals(canonicalText("busco antena wifi USB"), "busco adaptador wifi usb");
  assert(nameQueryTerms("busco una bombilla").includes("foco"));
  assert(nameQueryTerms("camara de vigilancia").includes("camara"));
});

Deno.test("ruteador, conmutador y micro sd encuentran los productos del catálogo de Render", () => {
  const catalogo: Product[] = [
    { id: 1, name: "Router N300 con 3 antenas", price: 100, stock: 2 },
    { id: 2, name: "Switch de 8 puertos Gigabit", price: 80, stock: 3 },
    { id: 3, name: "Memoria microSD 128 GB clase 10", price: 40, stock: 4 },
  ];
  const idsRender = (message: string) =>
    searchProducts(message, catalogo).matches.map((match) => match.product.id);
  assert(idsRender("busco un ruteador").includes(1));
  assert(idsRender("tienen ruteadores").includes(1));
  assert(idsRender("tienen conmutadores").includes(2));
  assert(idsRender("busco micro sd").includes(3));
});

Deno.test("errores leves de tienes se eliminan como relleno sin alterar modelo ni capacidad", () => {
  for (const query of ["tines ssd", "tinen ssd", "¿TIENES, SSD?"]) {
    assertEquals(importantTerms(query), ["ssd"]);
  }
  assertEquals(importantTerms("tines ssd NV2 de 1TB"), ["ssd", "nv2", "1tb"]);
  assertEquals(importantTerms("tienes un disco solido"), ["ssd"]);
});

const products: Product[] = [
  {
    id: 1,
    name: "SSD Kingston NV2 1TB M.2 NVMe",
    brand: "Kingston",
    sku: "K-NV2-1TB",
    barcode: "1234567890123",
    price: 200,
    stock: 3,
  },
  {
    id: 2,
    name: "SSD Kingston NV2 2TB M.2 NVMe",
    brand: "Kingston",
    sku: "K-NV2-2TB",
    price: 400,
    stock: 2,
  },
  {
    id: 3,
    name: "SSD Kingston NV2 500GB M.2 NVMe",
    brand: "Kingston",
    sku: "K-NV2-500GB",
    price: 100,
    stock: 2,
  },
  {
    id: 4,
    name: "SSD Kingston NV3 1TB M.2 NVMe",
    brand: "Kingston",
    sku: "K-NV3-1TB",
    price: 220,
    stock: 3,
  },
  { id: 5, name: "Memoria USB-C 32GB", price: 30, stock: 2 },
  {
    id: 6,
    name: "Impresora Epson EcoTank L3110",
    brand: "Epson",
    price: 740,
    stock: 5,
  },
  { id: 7, name: "Teclado USB", price: 50, stock: 4 },
];
const ids = (message: string) =>
  searchProducts(message, products).matches.map((match) => match.product.id);

Deno.test("solo el nombre identifica y clasifica: cambiar descripción, marca, categoría, SKU y barras no altera resultados", () => {
  const catalog: Product[] = [
    {
      id: 99,
      name: "Sensor ambiental Zeta 1200",
      price: 30,
      stock: 2,
      description: "PalabraSecreta",
      brand: "MarcaSecreta",
      sku: "COD-EXCLUSIVO",
      barcode: "998877665544",
      categoryName: "CategoriaSecreta",
    },
    { id: 1, name: "Sensor Neptuno 1200", price: 50, stock: 3 },
  ];
  for (
    const query of [
      "PalabraSecreta",
      "MarcaSecreta",
      "COD-EXCLUSIVO",
      "998877665544",
      "CategoriaSecreta",
    ]
  ) {
    assertEquals(searchProducts(query, catalog).matches, [], query);
  }
  assertEquals(
    searchProducts("Neptuno", catalog).matches.map((match) => match.product.id),
    [1],
  );
  const altered = catalog.map((product) => ({
    ...product,
    price: 99999,
    stock: 0,
    description: "Sensor Zeta Neptuno 1200",
    brand: "Zeta",
    sku: "1200",
    barcode: "1200",
    categoryName: "Zeta",
    categoryId: 1200,
  }));
  for (const query of ["sensor", "zeta 1200", "1200", "sensor neptuno"]) {
    const result = (items: Product[]) =>
      searchProducts(query, items).matches.map((match) => ({
        name: match.product.name,
        score: match.score,
      }));
    assertEquals(result(catalog), result(altered));
  }
  const twins = [catalog[0], { ...catalog[0], id: 2 }];
  assertEquals(
    searchProducts("sensor", twins).matches.map((match) => match.product.id),
    [99, 2],
  );
});

Deno.test("nombres dinámicos admiten orden libre, prefijos, abreviaturas, tildes y errores sin diccionarios de tipos", () => {
  const catalog: Product[] = [
    { id: 1, name: "Termómetro digital industrial T900", price: 1, stock: 1 },
    { id: 2, name: "Termometro digitalizado T901", price: 1, stock: 1 },
    { id: 3, name: "Termometor digita T902", price: 1, stock: 1 },
    { id: 4, name: "Termómetro digital", price: 1, stock: 1 },
    {
      id: 5,
      name: "Estabilizador servo automático 3000VA",
      price: 1,
      stock: 1,
    },
  ];
  assertEquals(
    searchProducts("DIGITAL   TERMOMETRO", catalog).matches.map((match) =>
      match.product.id
    ),
    [4, 1, 2, 3],
  );
  for (
    const query of [
      "term industrial",
      "t900",
      "industrial termometro",
      "termomtero industrial",
    ]
  ) {
    assertEquals(
      searchProducts(query, catalog).matches.map((match) => match.product.id),
      [1],
      query,
    );
  }
  assertEquals(
    searchProducts("estabil serv automatico", catalog).matches.map((match) =>
      match.product.id
    ),
    [5],
  );
  assertEquals(searchProducts("satélite inexistente", catalog).matches, []);
  assertEquals(nameQueryTerms("Quiero un disco sólido"), ["disco", "solido"]);
});

Deno.test("números y códigos se buscan dentro del nombre sin aproximar otros modelos", () => {
  const catalog: Product[] = [
    { id: 1, name: "Impresora L3110", price: 1, stock: 1 },
    { id: 2, name: "Impresora L3160", price: 1, stock: 1 },
    { id: 3, name: "SSD NV2 1TB", price: 1, stock: 1 },
    { id: 4, name: "SSD NV20 1TB", price: 1, stock: 1 },
    { id: 5, name: "Tarjeta RTX 4060 8GB", price: 1, stock: 1 },
    { id: 6, name: "Tarjeta RTX 4070 8GB", price: 1, stock: 1 },
  ];
  for (const query of ["3110", "L3110", "3110 impresora"]) {
    assertEquals(
      searchProducts(query, catalog).matches.map((match) => match.product.id),
      [1],
    );
  }
  assertEquals(
    searchProducts("nv2", catalog).matches.map((match) => match.product.id),
    [3],
  );
  assertEquals(
    searchProducts("4060", catalog).matches.map((match) => match.product.id),
    [5],
  );
  assertEquals(
    searchProducts("RTX4060", catalog).matches.map((match) => match.product.id),
    [5],
  );
  assertEquals(searchProducts("NV3", catalog).matches, []);
  assertEquals(searchProducts("SSD 2TB", catalog).matches, []);
});

Deno.test("un nombre completo conserva sus palabras aunque incluya para o más de dieciséis términos", () => {
  const full =
    "Sensor digital para exteriores resistente al agua modelo ambiental solar con lectura remota y pantalla táctil de alta precisión serie industrial X900";
  const catalog: Product[] = [{ id: 1, name: full, price: 1, stock: 1 }];
  const result = searchProducts(full, catalog);
  assertEquals(result.matches.map((match) => match.product.name), [full]);
  assert(result.entities.terms.includes("exteriores"));
  assert(result.matches[0].specific);
});

Deno.test("identifica SSD dentro de relatos extensos y conserva marca, modelo y capacidad", () => {
  for (
    const message of [
      "Quiero comprar un SSD para mejorar mi computadora que está funcionando muy lenta últimamente y quisiera ver las alternativas que ofrecen",
      "Hola buenas tardes estaba revisando varias alternativas y comparando cosas en internet sin decidir todavía qué es lo mejor pero ahora necesito comprar un SSD porque mi computadora está muy lenta y quiero cambiarla",
      `Estimados ${
        "estuve revisando distintas opciones y conversando sobre mejoras del equipo "
          .repeat(8)
      } quiero comprar un SSD ${
        "agradecería bastante recibir ayuda durante la elección y conocer alternativas "
          .repeat(8)
      }`,
    ]
  ) {
    assertEquals(productQueryTerms(message, products), ["ssd"]);
    assertEquals(new Set(ids(message)), new Set([1, 2, 3, 4]));
  }
  assertEquals(
    ids(
      "Me gustaría comprar un SSD Kingston NV2 de 1TB para acelerar mi computadora porque hoy trabaja lentamente",
    ),
    [1],
  );
  assertEquals(
    ids("Quiero un SSD Kingston NV9 1TB para mejorar mi equipo"),
    [],
  );
  assertEquals(
    ids(
      "Quiero comprar un SSD marca inexistente 2TB para mejorar mi computadora",
    ),
    [],
  );
  assertEquals(
    ids("Quiero comprar un SSD para mi computadora de marca inexistente"),
    [],
  );
  assertEquals(
    ids("Quiero comprar un producto inexistente para usarlo con una impresora"),
    [],
  );
});

Deno.test("memoria RAM se identifica por el nombre y no devuelve memoria USB ni equipos que solo la mencionan", () => {
  const catalog: Product[] = [
    {
      id: 101,
      name: "Memoria RAM Kingston Fury 8GB DDR4",
      price: 80,
      stock: 2,
      brand: "Kingston",
    },
    {
      id: 102,
      name: "Memoria RAM Kingston Fury 16GB DDR5",
      price: 160,
      stock: 2,
      brand: "Kingston",
    },
    { id: 103, name: "Memoria USB Kingston 32GB", price: 30, stock: 2 },
    {
      id: 104,
      name: "Laptop de oficina",
      price: 1000,
      stock: 2,
      description: "Incluye memoria RAM y SSD",
    },
  ];
  for (
    const query of [
      "necesito el una memoria ram",
      "necesito el una memora ram",
      "Hola quisiera comprar una memoria ram para aumentar la velocidad de mi computadora porque se demora demasiado al abrir programas",
    ]
  ) {
    assertEquals(
      searchProducts(query, catalog).matches.map((match) => match.product.id),
      [101, 102],
    );
  }
  assertEquals(
    searchProducts(
      "Quiero memoria ram de 16 GB DDR4 para mi computadora",
      catalog,
    ).matches,
    [],
  );
  assertEquals(
    searchProducts(
      "Quiero memoria ram de 16 GB DDR5 para mi computadora",
      catalog,
    ).matches.map((match) => match.product.id),
    [102],
  );
  assertEquals(
    searchProducts(
      "Necesito una memoria ram para mi computadora",
      catalog.slice(2),
    ).matches,
    [],
  );
  assertEquals(searchProducts("quiero comprar un ssd", catalog).matches, []);
});

Deno.test("normalización técnica conserva USB-C, M.2, NVMe, RTX 4060, DDR4 y DDR5", () => {
  assertEquals(
    normalizeSearchText(
      " ¡USB-C, M.2 NVMe, RTX 4060 DDR4 DDR5! 1 TB / 500 GB ",
    ),
    "usb-c m.2 nvme rtx 4060 ddr4 ddr5 1tb 500gb",
  );
  assertEquals(normalizeText(" MENÚ principal! "), "menu principal");
  assertEquals(tokenSimilarity("ddr4", "ddr5"), 0);
  assertEquals(tokenSimilarity("4060", "4070"), 0);
  assertEquals(tokenSimilarity("usb-c", "usb-b"), 0);
});

Deno.test("frases equivalentes, plurales y sinónimos extraen el mismo tipo de producto", () => {
  for (
    const message of [
      "QUIERO UN SSD!!!",
      "quiero un ssd",
      "Deseo un SSD",
      "Necesito comprar un SSD",
      "Estoy buscando un SSD",
      "Venden SSD",
      "Tienen SSD",
      "Muéstrame los SSD",
      "SSDs",
    ]
  ) {
    assertEquals(importantTerms(message), ["ssd"], message);
    assertEquals(new Set(ids(message)), new Set([1, 2, 3, 4]), message);
  }
  for (const message of ["Quiero un USB", "Necesito una memoria USB"]) {
    assert(ids(message).includes(5));
  }
  assertEquals(ids("Tienen teclados"), [7]);
  assertEquals(ids("Busco un disco de estado sólido"), []);
});

Deno.test("entidades reales separan marca, identificador técnico y capacidad sin inventar datos", () => {
  const entities = extractEntities(
    "Quiero un SSD Kingston NV2 de 1 TB",
    products,
  );
  assertEquals(entities.terms, ["ssd", "kingston", "nv2", "1tb"]);
  assertEquals(entities.capacities, ["1tb"]);
  assertEquals(entities.models, ["nv2"]);
  assertEquals(ids("SSD Kingston NV2 1TB"), [1]);
  assertEquals(ids("SSD Kingston NV2 2 TB"), [2]);
  assertEquals(ids("SSD Kingston NV2 500GB"), [3]);
  assertEquals(ids("SSD Kingston NV3 1TB"), [4]);
});

Deno.test("códigos exactos, nombres y errores leves conservan prioridad y no aproximan modelos", () => {
  assertEquals(ids("SKU K-NV2-1TB"), []);
  assertEquals(ids("1234567890123"), []);
  assert(searchProducts("NV2 1TB", products).matches[0].specific);
  assertEquals(ids("impresroa epsom"), [6]);
  assertEquals(ids("Deseo una impresora Epson"), [6]);
  assertEquals(ids("impresora epsno"), [6]);
  assertEquals(ids("SSD Kingston NV9 1TB"), []);
  assertEquals(ids("1234567890124"), []);
});

Deno.test("no admite coincidencias solo por una palabra cuando otros atributos contradicen la consulta", () => {
  assertEquals(ids("SSD marca inexistente 2TB"), []);
  assertEquals(ids("SSD Kingston 4TB"), []);
  assertEquals(ids("producto totalmente inexistente"), []);
  assertEquals(ids("quiero"), []);
  assertEquals(
    searchProducts("impresora", [...products, {
      id: 99,
      name: "Impresora",
      price: 1,
      stock: 1,
      active: false,
    }]).matches.map((match) => match.product.id),
    [6],
  );
});

Deno.test("los modelos y capacidades parecidos mantienen múltiples coincidencias para aclaración", () => {
  const result = searchProducts("SSD Kingston NV2", products);
  assertEquals(result.matches.length, 3);
  assertEquals(
    searchProducts("SSD", products).matches.every((match) => !match.specific),
    true,
  );
  const duplicate = {
    ...products[0],
    id: 8,
    name: "SSD Kingston NV2 1TB M.2 NVMe edición especial",
  };
  assertEquals(
    searchProducts("SSD Kingston NV2 1TB", [...products, duplicate]).matches
      .length,
    2,
  );
});
