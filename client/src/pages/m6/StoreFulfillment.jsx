import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/context/AuthContext';
import { Layout } from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RequireRole } from '@/components/shell/RequireRole';
import { EmptyState, QueryState } from '@/components/shell/StateViews';
import { STORE_ROLES } from '@/components/shell/navConfig';
import { formatPkr, useCreateShipment, useMoveShipment, useShipments } from '@/lib/m6Api';

const NEXT = {
  pending: [{ to: 'packed', label: 'Mark packed' }],
  packed: [{ to: 'shipped', label: 'Mark shipped' }],
  shipped: [
    { to: 'in_transit', label: 'In transit' },
    { to: 'delivered', label: 'Delivered' },
    { to: 'failed', label: 'Delivery failed' },
  ],
  in_transit: [
    { to: 'delivered', label: 'Delivered' },
    { to: 'failed', label: 'Delivery failed' },
  ],
};
const STATUSES = [
  '',
  'pending',
  'packed',
  'shipped',
  'in_transit',
  'delivered',
  'failed',
  'returned',
];
const label = (s) => (s ? s.replace('_', ' ') : 'All');

export default function StoreFulfillment() {
  const [status, setStatus] = useState('');
  const [orderId, setOrderId] = useState('');
  const queryClient = useQueryClient();
  const query = useShipments({ status, pageSize: 50 });
  const confirmedOrders = useQuery({
    queryKey: ['store-confirmed-orders'],
    queryFn: () => api('/orders?status=confirmed&pageSize=25'),
  });
  const create = useCreateShipment();
  const move = useMoveShipment();

  const onCreate = (e) => {
    e.preventDefault();
    create.mutate(orderId.trim(), {
      onSuccess: (b) => {
        toast.success(`Shipment created. Tracking ${b.data.trackingNumber}`);
        setOrderId('');
        queryClient.invalidateQueries({ queryKey: ['store-confirmed-orders'] });
      },
      onError: (err) => toast.error(err.message),
    });
  };
  const onMove = (id, to) =>
    move.mutate(
      { id, status: to },
      {
        onSuccess: () => toast.success(`Marked ${label(to)}`),
        onError: (err) => toast.error(err.message),
      },
    );

  return (
    <Layout>
      <div className="container mx-auto px-4 py-10">
        <RequireRole roles={STORE_ROLES}>
          <h1 className="mb-6 text-3xl font-bold">Orders to ship</h1>

          <form
            onSubmit={onCreate}
            className="mb-8 flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4"
            aria-labelledby="create-shipment"
          >
            <h2 id="create-shipment" className="w-full text-lg font-semibold">
              Create a shipment
            </h2>
            {(confirmedOrders.data?.data?.length || 0) > 0 && (
              <div className="w-full">
                <Label htmlFor="ship-order-select">Confirmed orders ready to ship</Label>
                <select
                  id="ship-order-select"
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                >
                  <option value="">Select a confirmed order…</option>
                  {confirmedOrders.data.data.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} — {formatPkr(o.totalPkr)} ({new Date(o.placedAt).toLocaleDateString('en-PK')})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="min-w-[280px] flex-1">
              <Label htmlFor="ship-order-id">Order ID</Label>
              <Input
                id="ship-order-id"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                placeholder="Paste the confirmed order's ID"
                required
                pattern="[0-9a-fA-F-]{36}"
                aria-describedby="ship-order-help"
              />
              <p id="ship-order-help" className="mt-1 text-sm text-muted-foreground">
                Only confirmed (paid or cash on delivery) orders can be shipped.
              </p>
            </div>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? 'Creating…' : 'Create shipment'}
            </Button>
          </form>

          <div className="mb-4 flex items-center gap-3">
            <Label htmlFor="ship-filter">Show</Label>
            <select
              id="ship-filter"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="h-10 rounded-xl border border-input bg-background px-3"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </select>
          </div>

          <QueryState
            query={query}
            loadingLabel="Loading shipments…"
            isEmpty={(b) => b.data.length === 0}
            empty={
              <EmptyState title="No shipments" message="Shipments you create will appear here." />
            }
          >
            {(b) => (
              <div className="overflow-x-auto rounded-2xl border">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Shipments for your store</caption>
                  <thead className="bg-secondary/50">
                    <tr>
                      <th scope="col" className="p-3">
                        Order
                      </th>
                      <th scope="col" className="p-3">
                        Tracking
                      </th>
                      <th scope="col" className="p-3">
                        Status
                      </th>
                      <th scope="col" className="p-3">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {b.data.map((s) => (
                      <tr key={s.id} className="border-t">
                        <td className="p-3 font-medium">{s.orderNumber}</td>
                        <td className="p-3">
                          {s.trackingUrl ? (
                            <a
                              href={s.trackingUrl}
                              className="underline underline-offset-4"
                              target="_blank"
                              rel="noreferrer"
                            >
                              {s.trackingNumber}
                              <span className="sr-only"> (opens in a new tab)</span>
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="p-3 capitalize">{label(s.status)}</td>
                        <td className="p-3">
                          <div className="flex flex-wrap gap-2">
                            {(NEXT[s.status] || []).map((n) => (
                              <Button
                                key={n.to}
                                size="sm"
                                variant={n.to === 'failed' ? 'outline' : 'default'}
                                disabled={move.isPending}
                                onClick={() => onMove(s.id, n.to)}
                                aria-label={`${n.label} for order ${s.orderNumber}`}
                              >
                                {n.label}
                              </Button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </QueryState>
        </RequireRole>
      </div>
    </Layout>
  );
}
