/**
 * React Query hooks for M6 APIs (payments, shipments, returns, invoices, reports, notifications).
 * Uses M3's `api` helper (cookies are sent automatically).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/context/AuthContext';

const qs = (params) => {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {}))
    if (v !== undefined && v !== '' && v !== null) search.set(k, String(v));
  const s = search.toString();
  return s ? `?${s}` : '';
};

export const formatPkr = (value) =>
  `PKR ${Number(value || 0).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const invoiceUrl = (orderId) =>
  `${import.meta.env.VITE_API_URL || '/api/v1'}/invoices/${orderId}`;

// ---- Payments ----
export function useStartPayment() {
  return useMutation({
    mutationFn: ({ orderId, method }) =>
      api('/payments', { method: 'POST', body: JSON.stringify({ orderId, method }) }).then(
        (b) => b.data,
      ),
  });
}

export function useSimulatePayment() {
  return useMutation({
    mutationFn: ({ paymentId, outcome }) =>
      api(`/payments/${encodeURIComponent(paymentId)}/simulate`, {
        method: 'POST',
        body: JSON.stringify({ outcome }),
      }).then((b) => b.data),
  });
}

// ---- Notifications ----
export function useNotifications(params) {
  return useQuery({
    queryKey: ['notifications', params],
    queryFn: () => api(`/notifications${qs(params)}`),
  });
}
export function useMarkRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id) => api(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['notifications'] }),
  });
}
export function useMarkAllRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

// ---- Shipments (store staff) ----
export function useShipments(params) {
  return useQuery({
    queryKey: ['shipments', params],
    queryFn: () => api(`/shipments${qs(params)}`),
  });
}
export function useCreateShipment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (orderId) =>
      api('/shipments', { method: 'POST', body: JSON.stringify({ orderId }) }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['shipments'] }),
  });
}
export function useMoveShipment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }) =>
      api(`/shipments/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['shipments'] }),
  });
}

// ---- Returns ----
export function useReturns(params) {
  return useQuery({ queryKey: ['returns', params], queryFn: () => api(`/returns${qs(params)}`) });
}
export function useRequestReturn() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body) => api('/returns', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['returns'] }),
  });
}
export function useDecideReturn() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, decision }) => api(`/returns/${id}/${decision}`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['returns'] }),
  });
}

// ---- Reports ----
export function useReport(name, params) {
  return useQuery({
    queryKey: ['reports', name, params],
    queryFn: () => api(`/reports/${name}${qs(params)}`),
  });
}
