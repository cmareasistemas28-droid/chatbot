import { assert } from "jsr:@std/assert@1/assert";
import { assertEquals } from "jsr:@std/assert@1/equals";
import { EcommerceApi, EcommerceApiError } from "./ecommerce-api.ts";

function responseWithData<T>(data: T[]): Response {
  return new Response(JSON.stringify({ success: true, data }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.test("construye /categories y /products debajo de ECOMMERCE_API_BASE_URL", async () => {
  const urls: string[] = [];
  const request: typeof fetch = async (input) => {
    urls.push(String(input));
    return responseWithData([]);
  };

  const api = new EcommerceApi("https://prueba-host-lkan.onrender.com/api/v1/", 1000, request);
  await api.getCategories();
  await api.getProducts();

  assertEquals(urls, [
    "https://prueba-host-lkan.onrender.com/api/v1/categories",
    "https://prueba-host-lkan.onrender.com/api/v1/products",
  ]);
});

Deno.test("lee data y filtra elementos inactivos", async () => {
  const request: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/categories")) {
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
    assertEquals(error.resource, "products");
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
    assertEquals(error.resource, "categories");
    assert(error.message.includes("Tiempo de espera agotado"));
  }
});
