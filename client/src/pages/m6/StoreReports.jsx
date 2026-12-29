import { useState } from 'react';
import { Layout } from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RequireRole } from '@/components/shell/RequireRole';
import { EmptyState, QueryState } from '@/components/shell/StateViews';
import { STORE_ROLES } from '@/components/shell/navConfig';
import { formatPkr, useReport } from '@/lib/m6Api';

const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

function Section({ title, children }) {
  const id = `report-${title.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <section aria-labelledby={id} className="mb-10">
      <h2 id={id} className="mb-4 text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Table({ caption, columns, rows }) {
  return (
    <div className="overflow-x-auto rounded-2xl border">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-secondary/50">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={`p-3 ${c.numeric ? 'text-right' : ''}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id ?? i} className="border-t">
              {columns.map((c) => (
                <td key={c.key} className={`p-3 ${c.numeric ? 'text-right tabular-nums' : ''}`}>
                  {c.render ? c.render(r) : r[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function StoreReports() {
  const [range, setRange] = useState({ from: daysAgo(29), to: today() });
  const [draft, setDraft] = useState(range);
  const sales = useReport('sales', range);
  const top = useReport('top-products', { ...range, limit: 10 });
  const stock = useReport('stock', { lowOnly: true });
  const byStatus = useReport('orders-by-status', range);

  return (
    <Layout>
      <div className="container mx-auto px-4 py-10">
        <RequireRole roles={STORE_ROLES}>
          <h1 className="mb-6 text-3xl font-bold">Store reports</h1>
          <form
            className="mb-8 flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              setRange(draft);
            }}
          >
            <div>
              <Label htmlFor="rep-from">From</Label>
              <Input
                id="rep-from"
                type="date"
                value={draft.from}
                max={draft.to}
                onChange={(e) => setDraft({ ...draft, from: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="rep-to">To</Label>
              <Input
                id="rep-to"
                type="date"
                value={draft.to}
                min={draft.from}
                onChange={(e) => setDraft({ ...draft, to: e.target.value })}
              />
            </div>
            <Button type="submit">Update</Button>
          </form>

          <Section title="Sales">
            <QueryState query={sales} loadingLabel="Loading sales…">
              {({ data }) => (
                <>
                  <dl className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {[
                      ['Orders', data.totals.orders],
                      ['Revenue', formatPkr(data.totals.revenuePkr)],
                      ['Average order', formatPkr(data.totals.averageOrderPkr)],
                      ['Refunded', formatPkr(data.totals.refundedPkr)],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-2xl border bg-card p-4">
                        <dt className="text-sm text-muted-foreground">{k}</dt>
                        <dd className="text-2xl font-bold tabular-nums">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  {data.byDay.length === 0 ? (
                    <EmptyState title="No sales in this period" />
                  ) : (
                    <Table
                      caption="Sales by day"
                      columns={[
                        { key: 'day', label: 'Day' },
                        { key: 'orders', label: 'Orders', numeric: true },
                        {
                          key: 'revenuePkr',
                          label: 'Revenue',
                          numeric: true,
                          render: (r) => formatPkr(r.revenuePkr),
                        },
                      ]}
                      rows={data.byDay.map((d) => ({ ...d, id: d.day }))}
                    />
                  )}
                </>
              )}
            </QueryState>
          </Section>

          <Section title="Top products">
            <QueryState
              query={top}
              isEmpty={(b) => b.data.length === 0}
              empty={<EmptyState title="No products sold in this period" />}
            >
              {({ data }) => (
                <Table
                  caption="Best-selling products"
                  columns={[
                    { key: 'productName', label: 'Product' },
                    { key: 'unitsSold', label: 'Units', numeric: true },
                    {
                      key: 'revenuePkr',
                      label: 'Revenue',
                      numeric: true,
                      render: (r) => formatPkr(r.revenuePkr),
                    },
                  ]}
                  rows={data.map((r) => ({ ...r, id: r.productId }))}
                />
              )}
            </QueryState>
          </Section>

          <Section title="Low stock">
            <QueryState
              query={stock}
              isEmpty={(b) => b.data.length === 0}
              empty={<EmptyState title="Nothing is running low" />}
            >
              {({ data }) => (
                <Table
                  caption="Variants at or below their low-stock level"
                  columns={[
                    { key: 'productName', label: 'Product' },
                    { key: 'sku', label: 'SKU' },
                    { key: 'available', label: 'Available', numeric: true },
                    { key: 'lowStockThreshold', label: 'Alert level', numeric: true },
                  ]}
                  rows={data.map((r) => ({ ...r, id: r.variantId }))}
                />
              )}
            </QueryState>
          </Section>

          <Section title="Orders by status">
            <QueryState
              query={byStatus}
              isEmpty={(b) => b.data.length === 0}
              empty={<EmptyState title="No orders in this period" />}
            >
              {({ data }) => (
                <Table
                  caption="Number and value of orders per status"
                  columns={[
                    { key: 'status', label: 'Status', render: (r) => r.status.replace('_', ' ') },
                    { key: 'orders', label: 'Orders', numeric: true },
                    {
                      key: 'valuePkr',
                      label: 'Value',
                      numeric: true,
                      render: (r) => formatPkr(r.valuePkr),
                    },
                  ]}
                  rows={data.map((r) => ({ ...r, id: r.status }))}
                />
              )}
            </QueryState>
          </Section>
        </RequireRole>
      </div>
    </Layout>
  );
}
