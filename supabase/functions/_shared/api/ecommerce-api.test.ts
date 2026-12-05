import { assert } from "jsr:@std/assert@1/assert";
import { assertEquals } from "jsr:@std/assert@1/equals";
import { EcommerceApi, EcommerceApiError } from "./ecommerce-api.ts";

function responseWithData<T>(data: T[]): Response {
  return new Response(JSON.stringify({ success: true, data }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.test("catálogo de 165 productos usa dos páginas de 100 conservando orden, filtros y caché", async () => {
  const rows = Array.from({ length: 165 }, (_, index) => ({
    id_producto: index + 1, nombre: `Producto ${index + 1}`, precio_final: index + 1,
    stock_libre: 2, activo: index !== 150,
  }));
  const requests: string[] = [];
  const api = new EcommerceApi("https://api.test/api/v1/", 1000, (input) => {
    const url = new URL(String(input));
    requests.push(url.href);
    assertEquals(url.pathname, "/api/v1/productos");
    assertEquals(url.searchParams.get("por_pagina"), "100");
    const page = Number(url.searchParams.get("page") ?? 1);
    return Promise.resolve(Response.json({ data: rows.slice((page - 1) * 100, page * 100),
      meta: { last_page: 2 }, links: { next: page === 1 ? "https://api.test/api/v1/productos?por_pagina=100&page=2" : null } }));
  });
  const products = await api.getProducts();
  assertEquals(products.map((product) => product.id), rows.filter((row) => row.activo).map((row) => row.id_producto));
  assertEquals(requests, ["https://api.test/api/v1/productos?por_pagina=100", "https://api.test/api/v1/productos?por_pagina=100&page=2"]);
  assertEquals(await api.getProducts(), products);
  assertEquals(requests.length, 2);
});

Deno.test("construye /categorias y /productos debajo de ECOMMERCE_API_BASE_URL", async () => {
  const urls: string[] = [];
  const request: typeof fetch = async (input) => {
    urls.push(String(input));
    return responseWithData([]);
  };

  const api = new EcommerceApi("https://ecomers-ciber-max-laravel.onrender.com/api/v1/", 1000, request);
  await api.getCategories();
  await api.getProducts();

  assertEquals(urls, [
    "https://ecomers-ciber-max-laravel.onrender.com/api/v1/categorias?arbol=1&por_pagina=100",
    "https://ecomers-ciber-max-laravel.onrender.com/api/v1/productos?por_pagina=100",
  ]);
});

Deno.test("lee data y filtra elementos inactivos", async () => {
  const request: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes("/categorias?")) {
      return responseWithData([
        { id: 1, name: "Activa", active: true },
        { id: 2, name: "Inactiva", active: false },
      ]);
    }
    return responseWithData([
      { id: 1, name: "Producto activo", price: 10, stock: 2, active: true },
      { id: 2, name: "Producto inactivo", price: 20, stock: 0, active: "false" },
    ]);
  };

  const api = new EcommerceApi("https://api.test/api/v1", 1000, request);
  assertEquals((await api.getCategories()).map((category) => category.name), ["Activa"]);
  assertEquals((await api.getProducts()).map((product) => product.name), ["Producto activo"]);
});

Deno.test("convierte HTTP 500 en EcommerceApiError diagnosticable", async () => {
  const request: typeof fetch = async () => new Response(JSON.stringify({ message: "Servicio temporalmente no disponible" }), {
    status: 500,
    headers: { "Content-Type": "application/json" },
  });
  const api = new EcommerceApi("https://api.test/api/v1", 1000, request);

  try {
    await api.getProducts();
    throw new Error("Se esperaba un error HTTP 500");
  } catch (error) {
    assert(error instanceof EcommerceApiError);
    assertEquals(error.status, 500);
    assertEquals(error.resource, "productos?por_pagina=100");
    assertEquals(error.kind, "http");
    assert(error.message.includes("Servicio temporalmente no disponible"));
  }
});

Deno.test("convierte AbortError en error de timeout", async () => {
  const request: typeof fetch = async () => {
    throw new DOMException("The operation was aborted", "AbortError");
  };
  const api = new EcommerceApi("https://api.test/api/v1", 1, request);

  try {
    await api.getCategories();
    throw new Error("Se esperaba un error de timeout");
  } catch (error) {
    assert(error instanceof EcommerceApiError);
    assertEquals(error.kind, "timeout");
    assertEquals(error.resource, "categorias?arbol=1&por_pagina=100");
    assert(error.message.includes("Tiempo de espera agotado"));
  }
});

Deno.test("productos Laravel: filtra por id de hoja y recorre todas las páginas", async () => {
  const urls: string[] = [];
  const api = new EcommerceApi("https://api.test/api/v1/", 1000, async (url) => {
    urls.push(String(url));
    return Response.json({ data: String(url).includes("page=2")
      ? [{ id_producto: 2, nombre: "Impresora", id_categoria: 91, precio_final: 650, stock_libre: 5, activo: true }]
      : [{ id_producto: 1, nombre: "Impresora A", id_categoria: 91, precio_final: 20, stock_libre: 1, activo: true }], meta: { last_page: 2 } });
  });
  const products = await api.getProductsByCategory(91);
  assertEquals(products.map((item) => [item.id, item.name, item.price, item.stock]), [[1, "Impresora A", 20, 1], [2, "Impresora", 650, 5]]);
  assertEquals(urls, ["https://api.test/api/v1/productos?id_categoria=91&por_pagina=100", "https://api.test/api/v1/productos?id_categoria=91&por_pagina=100&page=2"]);
});

Deno.test("conserva los campos de Laravel necesarios para la ficha del producto", async () => {
  const api = new EcommerceApi("https://api.test", 1000, async () => Response.json({ data: [{
    id_producto: 4, nombre: "Impresora", precio_final: 850, stock_libre: 5, sku: "40403000004", activo: true,
    descripcion: "Multifuncional WiFi", garantia_meses: 12, marca: { nombre: "HP" },
    subcategoria: { id_categoria: 91, nombre: "Multifuncionales" },
    unidad_medida: { nombre: "Unidad" }, imagen_principal: { url: "https://api.test/imagen.jpg" },
  }] }));
  const [product] = await api.getProducts();
  assertEquals([product.sku, product.description, product.warrantyMonths, product.unit, product.imageUrl],
    ["40403000004", "Multifuncional WiFi", 12, "Unidad", "https://api.test/imagen.jpg"]);
});

Deno.test("enlace de tienda usa slug o ID reales y rechaza plantillas inválidas", () => {
  const previous = Deno.env.get("ECOMMERCE_PRODUCT_URL_TEMPLATE");
  const api = new EcommerceApi("https://api.test");
  const product = {id:42,slug:"producto / especial?",name:"Producto",price:10,stock:2};
  try {
    Deno.env.set("ECOMMERCE_PRODUCT_URL_TEMPLATE","https://cibermax.example/productos/{slug}");
    assertEquals(api.getProductWebUrl(product),"https://cibermax.example/productos/producto%20%2F%20especial%3F");
    assertEquals(api.getProductWebUrl({...product,slug:undefined}),undefined);
    Deno.env.set("ECOMMERCE_PRODUCT_URL_TEMPLATE","https://cibermax.example/productos/{id}");
    assertEquals(api.getProductWebUrl(product),"https://cibermax.example/productos/42");
    for(const template of ["", "https://cibermax.example/", "javascript:alert('{slug}')", "invalid/{slug}"]) {
      Deno.env.set("ECOMMERCE_PRODUCT_URL_TEMPLATE",template);
      assertEquals(api.getProductWebUrl(product),undefined);
    }
  } finally {
    if(previous === undefined) Deno.env.delete("ECOMMERCE_PRODUCT_URL_TEMPLATE");
    else Deno.env.set("ECOMMERCE_PRODUCT_URL_TEMPLATE",previous);
  }
});
