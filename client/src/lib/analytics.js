import { getCsrfToken } from '@/context/AuthContext';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '');

/**
 * Lightweight analytics helper (T7.10).
 * Tracks: browse, add_to_cart, begin_checkout, purchase.
 */
export function track(event, props = {}) {
  const payload = { event, props };

  getCsrfToken()
    .then((csrf) =>
      fetch(`${API_BASE_URL}/analytics/events`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': csrf } : {}),
        },
        body: JSON.stringify(payload),
        keepalive: true,
      }),
    )
    .catch(() => {
      // Analytics must never break user flows.
    });
}
