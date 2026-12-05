import type { Category, Product } from "../types.ts";
import { timeOperation } from "../performance-log.ts";
export const CATALOG_CACHE_TTL_MS = 30_000;
export const ECOMMERCE_PAGE_SIZE = 100;

interface ApiResponse<T> { success?: boolean; data?: T[] | T; message?: string; meta?: { last_page?: number }; links?: { next?: string | null }; }

/** Catálogo público compartido; nunca guarda datos ni preferencias de clientes. */
class CatalogCache<T> {
  private readonly values = new Map<string, { expiresAt: number; value: T }>();
  private readonly pending = new Map<string, Promise<T>>();
  constructor(private readonly now: () => number, private readonly ttlMs = CATALOG_CACHE_TTL_MS) {}
  get(key: string, load: () => Promise<T>): Promise<T> {
    const cached = this.values.get(key);
    if (cached && cached.expiresAt > this.now()) return Promise.resolve(cached.value);
    const running = this.pending.get(key);
    if (running) return running;
    const promise = load().then((value) => {
      if (this.values.size >= 32 && !this.values.has(key)) this.values.delete(this.values.keys().next().value!);
      this.values.set(key, { value, expiresAt: this.now() + this.ttlMs });
      return value;
    }).finally(() => this.pending.delete(key));
    this.pending.set(key, promise);
    return promise;
  }
}

export type EcommerceApiErrorKind = "http" | "timeout" | "network" | "invalid_response";

export class EcommerceApiError extends Error {
  constructor(
    message: string,
    public readonly resource: string,
    public readonly kind: EcommerceApiErrorKind,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "EcommerceApiError";
  }
}

function isActive(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === "string") return !["false", "0", "inactive", "inactivo"].includes(value.toLowerCase());
  return value !== false && value !== 0;
}

function parseCategory(value: unknown): Category {
  const row = value as Record<string, unknown> | null;
  const id = row?.id_categoria ?? row?.id;
  const name = row?.nombre ?? row?.name;
  const children = row?.hijos ?? row?.subcategorias;
  if (!row || (typeof id !== "number" && typeof id !== "string") || typeof name !== "string" || !name.trim() ||
    (children != null && !Array.isArray(children))) {
    throw new EcommerceApiError("Categoría o subcategorías inválidas", "categorias", "invalid_response");
  }
  return { id, name, slug: typeof row.slug === "string" ? row.slug : undefined,
    description: typeof row.descripcion === "string" ? row.descripcion : undefined,
    active: isActive(row.activo ?? row.active),
    subcategories: Array.isArray(children) ? children.map(parseCategory).filter((category) => category.active) : row.es_hoja === false ? undefined : [],
    ...(typeof row.es_hoja === "boolean" ? { isLeaf: row.es_hoja } : {}),
  };
}
function parseProduct(row: Record<string, unknown>): Product {
      const id = row.id_producto ?? row.id;
      const name = row.nombre ?? row.name;
      if ((typeof id !== "number" && typeof id !== "string") || typeof name !== "string") {
        throw new EcommerceApiError("Producto sin identificador o nombre válido", "productos", "invalid_response");
      }
      const category = row.subcategoria as Record<string, unknown> | undefined;
      const brand = row.marca as Record<string, unknown> | undefined;
      const image = (row.imagen_principal ?? (Array.isArray(row.imagenes) ? row.imagenes.find((item) => item?.es_principal) ?? row.imagenes[0] : undefined)) as Record<string, unknown> | undefined;
      const unit = row.unidad_medida as Record<string, unknown> | undefined;
      return { id, name, price: (row.precio_final ?? row.precio_venta_con_igv ?? row.price) as number | string,
        slug: typeof row.slug === "string" ? row.slug : undefined,
        stock: (row.stock_libre ?? row.stock) as number | string,
        categoryId: (row.id_categoria ?? category?.id_categoria ?? row.categoryId) as string | number | undefined,
        categoryName: (category?.nombre ?? row.categoryName) as string | undefined,
        brand: (brand?.nombre ?? row.brand) as string | undefined,
        description: (row.descripcion ?? row.description) as string | undefined,
        sku: typeof row.sku === "string" ? row.sku : undefined,
        ...(typeof row.codigo_barras === "string" && row.codigo_barras.trim() ? { barcode: row.codigo_barras } : {}),
        warrantyMonths: typeof row.garantia_meses === "number" ? row.garantia_meses : undefined,
        unit: typeof unit?.nombre === "string" ? unit.nombre : undefined,
        imageUrl: typeof image?.url === "string" ? image.url : undefined,
        active: isActive(row.activo ?? row.active) };

}
export class EcommerceApi {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly request: typeof fetch;
  private readonly categoriesCache: CatalogCache<Category[]>;
  private readonly productsCache: CatalogCache<Product[]>;

  constructor(
    baseUrl = Deno.env.get("ECOMMERCE_API_BASE_URL") ?? "",
    timeoutMs = 60000,
    request: typeof fetch = fetch,
    now: () => number = Date.now,
  ) {
    this.baseUrl = baseUrl.trim().replace(/\/+$/, "");
    this.timeoutMs = timeoutMs;
    this.request = request;
    this.categoriesCache = new CatalogCache(now);
    this.productsCache = new CatalogCache(now);
  }

  getCategories(): Promise<Category[]> {
    return this.categoriesCache.get("tree", async () => {
      const rows = await this.fetchData<Record<string, unknown>>("categorias?arbol=1&por_pagina=100");
      return rows.map(parseCategory).filter((category) => category.active);
    });
  }

  getProducts(): Promise<Product[]> {
    return this.productsCache.get("all", async () =>
      (await this.fetchData<Record<string, unknown>>(`productos?por_pagina=${ECOMMERCE_PAGE_SIZE}`)).map(parseProduct).filter((product) => product.active));
  }

  async getCategory(id: string | number): Promise<Category> {
    const rows = await this.fetchData<unknown>(`categorias/${encodeURIComponent(String(id))}`, true);
    const category = parseCategory(rows[0]);
    if (String(category.id) !== String(id)) throw new EcommerceApiError("El detalle no corresponde a la categoría solicitada", "categorias", "invalid_response");
    return category;
  }

  async getProduct(id: string | number): Promise<Product> {
    const rows = await this.fetchData<Record<string, unknown>>(`productos/${encodeURIComponent(String(id))}`, true);
    if (!rows[0] || typeof rows[0] !== "object") throw new EcommerceApiError("Detalle de producto inválido", "productos", "invalid_response");
    const product = parseProduct(rows[0]);
    if (String(product.id) !== String(id)) throw new EcommerceApiError("El detalle no corresponde al producto solicitado", "productos", "invalid_response");
    return product;
  }

  getProductWebUrl(product: Product): string | undefined {
    const template = Deno.env.get("ECOMMERCE_PRODUCT_URL_TEMPLATE")?.trim();
    if (!template || !/\{(?:slug|id)\}/.test(template) || template.includes("{slug}") && !product.slug) return undefined;
    try {
      const url = new URL(template.replaceAll("{slug}", encodeURIComponent(product.slug ?? ""))
        .replaceAll("{id}", encodeURIComponent(String(product.id))));
      return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : undefined;
    } catch { return undefined; }
  }

  getProductsByCategory(id: string | number): Promise<Product[]> {
    const query = new URLSearchParams({ id_categoria: String(id), por_pagina: String(ECOMMERCE_PAGE_SIZE) });
    return this.productsCache.get(`category:${id}`, async () =>
      (await this.fetchData<Record<string, unknown>>(`productos?${query}`)).map(parseProduct).filter((product) => product.active));
  }

  async getCatalog(): Promise<{ categories: Category[]; products: Product[] }> {
    const [categories, products] = await Promise.all([this.getCategories(), this.getProducts()]);
    return { categories, products };
  }

  private async fetchData<T>(resource: string, single = false): Promise<T[]> {
    if (!this.baseUrl) throw new EcommerceApiError("ECOMMERCE_API_BASE_URL no configurada", resource, "invalid_response");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      let response: Response;
      try {
        response = await timeOperation("laravel.request", () => this.request(`${this.baseUrl}/${resource.replace(/^\/+/, "")}`, {
          method: "GET",
          headers: { accept: "application/json" }, signal: controller.signal,
        }));
      } catch (error) {
        if (this.isAbortError(error)) {
          throw new EcommerceApiError(`Tiempo de espera agotado consultando /${resource}`, resource, "timeout");
        }
        throw new EcommerceApiError(`No se pudo conectar con la API consultando /${resource}`, resource, "network");
      }

      if (!response.ok) {
        const details = await this.readErrorDetails(response);
        throw new EcommerceApiError(
          `La API respondió HTTP ${response.status} en /${resource}${details ? `: ${details}` : ""}`,
          resource,
          "http",
          response.status,
        );
      }

      try {
        const payload = await response.json() as ApiResponse<T> | T[];
        if (Array.isArray(payload)) return payload;
        if (payload && payload.success !== false) {
          if (single && payload.data && !Array.isArray(payload.data) && typeof payload.data === "object") return [payload.data];
          if (Array.isArray(payload.data)) {
            const rows = payload.data;
            const lastPage = payload.meta?.last_page ?? 1;
            if (!single) {
              const [path, query] = resource.split("?");
              const params = new URLSearchParams(query);
              const nextPage = Number(params.get("page") ?? 1) + 1;
              const hasMore = payload.links?.next !== undefined ? Boolean(payload.links.next) : nextPage <= lastPage;
              if (hasMore) {
                if (nextPage > 1000) throw new Error("Demasiadas páginas en el catálogo");
                params.set("page", String(nextPage));
                // Cada página conserva los filtros. La recursión procesa su propio links.next.
                rows.push(...await this.fetchData<T>(`${path}?${params}`));
              }
            }
            return rows;
          }
        }
        throw new Error("Se esperaba un arreglo data");
      } catch (error) {
        if (error instanceof EcommerceApiError) throw error;
        throw new EcommerceApiError(`La API devolvió JSON inválido en /${resource}`, resource, "invalid_response");
      }
    } finally {
      clearTimeout(timeout);
    }
  }

  private isAbortError(error: unknown): boolean {
    return error instanceof DOMException && error.name === "AbortError" ||
      error instanceof Error && error.name === "AbortError";
  }

  private async readErrorDetails(response: Response): Promise<string> {
    try {
      const body = await response.clone().json() as { message?: unknown; error?: unknown };
      const detail = typeof body.message === "string" ? body.message : typeof body.error === "string" ? body.error : "";
      return detail.replace(/\s+/g, " ").slice(0, 160);
    } catch {
      return "";
    }
  }
}
