import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Layout } from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RequireRole } from '@/components/shell/RequireRole';
import { EmptyState, QueryState } from '@/components/shell/StateViews';
import { STORE_ROLES } from '@/components/shell/navConfig';
import { formatPkr, useDecideReturn, useRequestReturn, useReturns } from '@/lib/m6Api';

function ReturnsTable({ rows, store, onDecide, busy }) {
  return (
    <div className="overflow-x-auto rounded-2xl border">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">
          {store ? 'Return requests for your store' : 'Your return requests'}
        </caption>
        <thead className="bg-secondary/50">
          <tr>
            <th scope="col" className="p-3">
              Requested
            </th>
            <th scope="col" className="p-3">
              Amount
            </th>
            <th scope="col" className="p-3">
              Reason
            </th>
            <th scope="col" className="p-3">
              Status
            </th>
            {store && (
              <th scope="col" className="p-3">
                Decision
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t">
              <td className="p-3">
                <time dateTime={r.createdAt}>
                  {new Date(r.createdAt).toLocaleDateString('en-PK')}
                </time>
              </td>
              <td className="p-3">{formatPkr(r.amountPkr)}</td>
              <td className="p-3">{r.reason}</td>
              <td className="p-3 capitalize">{r.status}</td>
              {store && (
                <td className="p-3">
                  {r.status === 'requested' ? (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => onDecide(r.id, 'approve')}
                        aria-label={`Approve refund of ${formatPkr(r.amountPkr)}`}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => onDecide(r.id, 'reject')}
                        aria-label={`Reject refund of ${formatPkr(r.amountPkr)}`}
                      >
                        Reject
                      </Button>
                    </div>
                  ) : (
                    '—'
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Customer: ask for a return and see past requests. Route: /returns-centre */
export function CustomerReturns() {
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({
    orderId: searchParams.get('orderId') || '',
    reason: '',
    amountPkr: '',
  });
  const query = useReturns({ pageSize: 50 });
  const request = useRequestReturn();

  const submit = (e) => {
    e.preventDefault();
    const body = { orderId: form.orderId.trim(), reason: form.reason.trim() };
    if (form.amountPkr) body.amountPkr = Number(form.amountPkr).toFixed(2);
    request.mutate(body, {
      onSuccess: () => {
        toast.success('Return requested. The store will review it.');
        setForm({ orderId: '', reason: '', amountPkr: '' });
      },
      onError: (err) => toast.error(err.message),
    });
  };

  return (
    <Layout>
      <div className="container mx-auto max-w-4xl px-4 py-10">
        <RequireRole roles={['customer']}>
          <h1 className="mb-6 text-3xl font-bold">Returns</h1>
          <form
            onSubmit={submit}
            className="mb-10 grid gap-4 rounded-2xl border bg-card p-5 sm:grid-cols-2"
            aria-labelledby="return-form"
          >
            <h2 id="return-form" className="text-lg font-semibold sm:col-span-2">
              Return a delivered order
            </h2>
            <div className="sm:col-span-2">
              <Label htmlFor="ret-order">Order ID</Label>
              <Input
                id="ret-order"
                required
                value={form.orderId}
                onChange={(e) => setForm({ ...form, orderId: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="ret-reason">Why are you returning it?</Label>
              <textarea
                id="ret-reason"
                required
                minLength={3}
                maxLength={500}
                rows={3}
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                className="w-full rounded-xl border border-input bg-background p-3"
              />
            </div>
            <div>
              <Label htmlFor="ret-amount">Amount (PKR, optional)</Label>
              <Input
                id="ret-amount"
                type="number"
                min="1"
                step="0.01"
                inputMode="decimal"
                value={form.amountPkr}
                onChange={(e) => setForm({ ...form, amountPkr: e.target.value })}
                aria-describedby="ret-amount-help"
              />
              <p id="ret-amount-help" className="mt-1 text-sm text-muted-foreground">
                Leave empty to return the whole order.
              </p>
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={request.isPending}>
                {request.isPending ? 'Sending…' : 'Request return'}
              </Button>
            </div>
          </form>

          <h2 className="mb-4 text-xl font-semibold">Your requests</h2>
          <QueryState
            query={query}
            isEmpty={(b) => b.data.length === 0}
            empty={
              <EmptyState
                title="No return requests"
                message="Requests you make will appear here."
              />
            }
          >
            {(b) => <ReturnsTable rows={b.data} />}
          </QueryState>
        </RequireRole>
      </div>
    </Layout>
  );
}

/** Store staff: approve or reject. Route: /store/returns */
export function StoreReturns() {
  const [status, setStatus] = useState('requested');
  const query = useReturns({ status, pageSize: 50 });
  const decide = useDecideReturn();
  const onDecide = (id, decision) =>
    decide.mutate(
      { id, decision },
      {
        onSuccess: () => toast.success(decision === 'approve' ? 'Refund sent' : 'Return rejected'),
        onError: (err) => toast.error(err.message),
      },
    );

  return (
    <Layout>
      <div className="container mx-auto px-4 py-10">
        <RequireRole roles={STORE_ROLES}>
          <h1 className="mb-6 text-3xl font-bold">Return requests</h1>
          <div className="mb-4 flex items-center gap-3">
            <Label htmlFor="ret-filter">Show</Label>
            <select
              id="ret-filter"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="h-10 rounded-xl border border-input bg-background px-3"
            >
              {['requested', 'completed', 'rejected', 'failed', ''].map((s) => (
                <option key={s} value={s}>
                  {s || 'All'}
                </option>
              ))}
            </select>
          </div>
          <QueryState
            query={query}
            isEmpty={(b) => b.data.length === 0}
            empty={
              <EmptyState
                title="Nothing to review"
                message="New return requests will appear here."
              />
            }
          >
            {(b) => (
              <ReturnsTable rows={b.data} store onDecide={onDecide} busy={decide.isPending} />
            )}
          </QueryState>
        </RequireRole>
      </div>
    </Layout>
  );
}
