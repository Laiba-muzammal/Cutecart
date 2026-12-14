import { getCsrfToken } from "@/context/AuthContext";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

/**
 * Lightweight analytics helper (T7.10).
 * Tracks: browse, add_to_cart, begin_checkout, purchase.
 */
export function track(event, props = {}) {
  const payload = { event, props };
  try {
    const url = `${API_BASE_URL}/analytics/events`;
    const csrf = getCsrfToken();
    if (!csrf && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
      navigator.sendBeacon(url, blob);
      return;
    }
    fetch(url, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(csrf ? { "x-csrf-token": csrf } : {}),
      },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Analytics must never break user flows
  }
}
