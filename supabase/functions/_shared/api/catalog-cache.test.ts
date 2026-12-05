import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { EcommerceApi, EcommerceApiError } from "./ecommerce-api.ts";

Deno.test("caché agrupa consultas simultáneas y conserva filtros por categoría", async () => {
  const requests: string[] = [];
  const api = new EcommerceApi(
    "https://api.test/api/v1/",
    1000,
    async (input) => {
      requests.push(String(input));
      await Promise.resolve();
      return Response.json({ data: [] });
    },
  );
  await Promise.all([api.getProducts(), api.getProducts(), api.getProducts()]);
  await Promise.all([api.getCategories(), api.getCategories()]);
  await Promise.all([
    api.getProductsByCategory(3),
    api.getProductsByCategory(3),
  ]);
  await api.getProductsByCategory(4);
  assertEquals(requests, [
    "https://api.test/api/v1/productos?por_pagina=100",
    "https://api.test/api/v1/categorias?arbol=1&por_pagina=100",
    "https://api.test/api/v1/productos?id_categoria=3&por_pagina=100",
    "https://api.test/api/v1/productos?id_categoria=4&por_pagina=100",
  ]);
});

Deno.test("caducidad no devuelve precios obsoletos y un error temporal no se guarda como catálogo válido", async () => {
  let time = 0;
  let fail = false;
  let amount = 10;
  let calls = 0;
  const api = new EcommerceApi("https://api.test", 1000, async () => {
    calls++;
    return fail ? Response.json({}, { status: 503 }) : Response.json({
      data: [{
        id_producto: 1,
        nombre: "Producto",
        precio_final: amount,
        stock_libre: 3,
      }],
    });
  }, () => time);
  assertEquals((await api.getProducts())[0].price, 10);
  amount = 20;
  assertEquals((await api.getProducts())[0].price, 10);
  assertEquals(calls, 1);
  time = 30_001;
  fail = true;
  await assertRejects(() => api.getProducts(), EcommerceApiError, "503");
  fail = false;
  assertEquals((await api.getProducts())[0].price, 20);
  assertEquals(calls, 3);
});

Deno.test("detalle de producto omite la caché para confirmar precio y stock reales", async () => {
  let price = 100;
  let stock = 2;
  let calls = 0;
  const api = new EcommerceApi("https://api.test", 1000, async () => {
    calls++;
    return Response.json({
      data: {
        id_producto: 1,
        nombre: "SSD",
        precio_final: price,
        stock_libre: stock,
      },
    });
  });
  assertEquals((await api.getProduct(1)).price, 100);
  price = 110;
  stock = 0;
  const fresh = await api.getProduct(1);
  assertEquals([fresh.price, fresh.stock], [110, 0]);
  assertEquals(calls, 2);
});
