import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { EcommerceApi, EcommerceApiError } from "./ecommerce-api.ts";

Deno.test("mapea el recurso Laravel y normaliza barras de la URL", async () => {
  for (const suffix of ["", "/", "///"]) {
    const api = new EcommerceApi(`https://api.test/api/v1${suffix}`, 1000, async (url, init) => {
      assertEquals(String(url), "https://api.test/api/v1/categorias?arbol=1&por_pagina=100");
      assertEquals(init?.method, "GET");
      return Response.json({ data: [
        { id_categoria: 1, nombre: "Cómputo", slug: "computo", activo: true, subcategorias: [] },
        { id_categoria: 6, nombre: "Oculta", activo: false },
      ], links: { next: null }, meta: { total: 2 } });
    });
    assertEquals(await api.getCategories(), [{ id: 1, name: "Cómputo", slug: "computo", description: undefined, active: true, subcategories: [] }]);
  }
});

Deno.test("rechaza respuestas inesperadas sin convertirlas en catálogo vacío", async () => {
  for (const payload of [null, {}, { data: {} }, { data: [{ id_categoria: 1 }] }, { success: false, data: [] }]) {
    const api = new EcommerceApi("https://api.test", 1000, async () => Response.json(payload));
    await assertRejects(() => api.getCategories(), EcommerceApiError);
  }
});

Deno.test("regresión 404: usa ECOMMERCE_API_BASE_URL y rutas Laravel en español", async () => {
  const original = Deno.env.get("ECOMMERCE_API_BASE_URL");
  Deno.env.set("ECOMMERCE_API_BASE_URL", "https://api.test/api/v1/");
  const urls: string[] = [];
  const request: typeof fetch = async (input, init) => {
    const url = String(input);
    urls.push(url);
    assertEquals(init?.method, "GET");
    if (url === "https://api.test/api/v1/categorias?arbol=1&por_pagina=100") {
      return Response.json({ data: [{ id_categoria: 4, nombre: "Informática", subcategorias: [
        { id_categoria: 22, nombre: "Impresión", es_hoja: false },
      ] }] });
    }
    if (url === "https://api.test/api/v1/categorias/22") {
      return Response.json({ data: { id_categoria: 22, nombre: "Impresión", subcategorias: [
        { id_categoria: 91, nombre: "Multifuncionales", es_hoja: true },
      ] } });
    }
    return new Response(null, { status: 404 });
  };
  try {
    const api = new EcommerceApi(undefined, 1000, request);
    const categories = await api.getCategories();
    assertEquals(categories[0].subcategories?.[0].id, 22);
    const detail = await api.getCategory(22);
    assertEquals(detail.subcategories?.map((category) => category.name), ["Multifuncionales"]);
    assertEquals(urls, ["https://api.test/api/v1/categorias?arbol=1&por_pagina=100", "https://api.test/api/v1/categorias/22"]);
  } finally {
    if (original === undefined) Deno.env.delete("ECOMMERCE_API_BASE_URL");
    else Deno.env.set("ECOMMERCE_API_BASE_URL", original);
  }
});

Deno.test("árbol Laravel: prefiere hijos, conserva tres niveles y no mezcla subcategorias parciales", async () => {
  const api = new EcommerceApi("https://api.test", 1000, async () => Response.json({data: [{
    id_categoria: 4, nombre: "Informática", subcategorias: [{id_categoria: 22, nombre: "Parcial"}],
    hijos: [{id_categoria: 22, nombre: "Impresión", hijos: [
      {id_categoria: 91, nombre: "Multifuncionales", hijos: []},
      {id_categoria: 92, nombre: "Oculta", activo: false, hijos: []},
    ]}],
  }]}));
  const [root] = await api.getCategories();
  assertEquals(root.subcategories?.[0].name, "Impresión");
  assertEquals(root.subcategories?.[0].subcategories?.map((node)=>node.id), [91]);
});

Deno.test("paginación del árbol sigue links.next conservando arbol y por_pagina", async () => {
  const urls: string[] = [];
  const api = new EcommerceApi("https://api.test/api/v1/", 1000, async (url) => {
    urls.push(String(url));
    const second = new URL(String(url)).searchParams.get("page") === "2";
    return Response.json({data: [{id_categoria: second ? 2 : 1, nombre: second ? "B" : "A", hijos: []}],
      links:{next: second ? null : "https://api.test/api/v1/categorias?page=2"}});
  });
  assertEquals((await api.getCategories()).map((node)=>node.name), ["A", "B"]);
  assertEquals(urls, ["https://api.test/api/v1/categorias?arbol=1&por_pagina=100", "https://api.test/api/v1/categorias?arbol=1&por_pagina=100&page=2"]);
});
