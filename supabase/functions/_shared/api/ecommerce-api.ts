import type { Category, Product } from "../types.ts";

interface ApiResponse<T> { success?: boolean; data?: T[]; message?: string; }
const DEFAULT_BASE_URL = "https://prueba-host-lkan.onrender.com/api/v1";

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

export class EcommerceApi {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly request: typeof fetch;
  private categoriesCache?: { expiresAt: number; value: Category[] };
  private productsCache?: { expiresAt: number; value: Product[] };

  constructor(
    baseUrl = Deno.env.get("ECOMMERCE_API_BASE_URL") ?? DEFAULT_BASE_URL,
    timeoutMs = 15000,
    request: typeof fetch = fetch,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.timeoutMs = timeoutMs;
    this.request = request;
  }

  async getCategories(): Promise<Category[]> {
    if (this.categoriesCache && this.categoriesCache.expiresAt > Date.now()) return this.categoriesCache.value;
    const categories = (await this.fetchData<Category>("categories")).filter((category) => isActive(category.active));
    this.categoriesCache = { value: categories, expiresAt: Date.now() + 30_000 };
    return categories;
  }

  async getProducts(): Promise<Product[]> {
    if (this.productsCache && this.productsCache.expiresAt > Date.now()) return this.productsCache.value;
    const products = (await this.fetchData<Product>("products")).filter((product) => isActive(product.active));
    this.productsCache = { value: products, expiresAt: Date.now() + 30_000 };
    return products;
  }

  async getCatalog(): Promise<{ categories: Category[]; products: Product[] }> {
    const [categories, products] = await Promise.all([this.getCategories(), this.getProducts()]);
    return { categories, products };
  }

  private async fetchData<T>(resource: string): Promise<T[]> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      let response: Response;
      try {
        response = await this.request(`${this.baseUrl}/${resource.replace(/^\/+/, "")}`, {
          headers: { accept: "application/json" }, signal: controller.signal,
        });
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
        return Array.isArray(payload.data) ? payload.data : [];
      } catch {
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
