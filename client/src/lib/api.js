export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "/api/v1"
).replace(/\/$/, "");

export const NEUTRAL_IMAGE_PLACEHOLDER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 400'%3E%3Crect width='400' height='400' rx='24' fill='%23f3f4f6'/%3E%3Ctext x='200' y='205' text-anchor='middle' font-family='sans-serif' font-size='18' fill='%239ca3af'%3ENo Image%3C/text%3E%3C/svg%3E";

export function formatPkr(amount) {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return "Rs. 0.00";
  return `Rs. ${num.toLocaleString("en-PK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

async function apiGet(path, params) {
  const url = new URL(`${API_BASE_URL}${path}`, window.location.origin);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    });
  }

  const res = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body?.error?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = body?.error?.code || "API_ERROR";
    throw err;
  }
  return body;
}

export function fetchProducts(params = {}) {
  const { q, ...rest } = params;
  if (q && String(q).trim().length > 0) {
    return apiGet("/products/search", { q: String(q).trim(), ...rest });
  }
  return apiGet("/products", rest);
}

export function fetchProductById(id) {
  return apiGet(`/products/${encodeURIComponent(id)}`);
}

export function fetchCategories() {
  return apiGet("/categories");
}
