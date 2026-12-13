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

export function toCartItem(product, variant = null) {
  const productId = product.productId || product.id;
  const variantId = variant?.id || product.variantId || null;
  const id = variantId ? `${productId}:${variantId}` : productId;

  const categoryName =
    typeof product.category === "string"
      ? product.category
      : product.category?.name || "Stationery";

  const rawPrice = variant?.price ?? product.price ?? 0;
  const numericPrice = Number(rawPrice);

  return {
    id,
    productId,
    variantId,
    sku: variant?.sku || product.sku || null,
    name: variant?.title ? `${product.name} (${variant.title})` : product.name,
    image:
      variant?.imageUrl ||
      product.imageUrl ||
      product.image ||
      NEUTRAL_IMAGE_PLACEHOLDER,
    category: categoryName,
    price: Number.isFinite(numericPrice) ? numericPrice : 0,
    storeId: product.store?.id || product.storeId || null,
  };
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

// Temporary dev-customer headers until M3 real auth is merged
export const DEV_CUSTOMER_HEADERS = {
  "x-user-id": "30000000-0000-4000-8000-000000000007",
  "x-role": "customer",
  "x-tenant-id": "10000000-0000-4000-8000-000000000001",
};

async function apiRequest(path, { method = "GET", body, headers = {} } = {}) {
  const url = new URL(`${API_BASE_URL}${path}`, window.location.origin);
  const res = await fetch(url.toString(), {
    method,
    headers: {
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.error?.code || "API_ERROR";
    throw err;
  }
  return data;
}

export function fetchWishlist() {
  return apiRequest("/wishlist", { headers: DEV_CUSTOMER_HEADERS });
}

export function addWishlistItem(payload) {
  return apiRequest("/wishlist", {
    method: "POST",
    body: payload,
    headers: DEV_CUSTOMER_HEADERS,
  });
}

export function removeWishlistItem(wishlistId) {
  return apiRequest(`/wishlist/${encodeURIComponent(wishlistId)}`, {
    method: "DELETE",
    headers: DEV_CUSTOMER_HEADERS,
  });
}

export function fetchProductReviews(idOrSlug, params = {}) {
  return apiGet(`/products/${encodeURIComponent(idOrSlug)}/reviews`, params);
}

export function postProductReview(idOrSlug, payload) {
  return apiRequest(`/products/${encodeURIComponent(idOrSlug)}/reviews`, {
    method: "POST",
    body: payload,
    headers: DEV_CUSTOMER_HEADERS,
  });
}
