/**
 * Store reports (T6.7). Every query runs under the store admin's RLS context,
 * so a seller only ever sees their own store's numbers.
 *
 * "Sales" counts orders that were paid or confirmed and not cancelled or returned.
 * Money is summed in SQL NUMERIC and returned as decimal strings (never floats).
 */
import { withTenantContext } from '../../db/pool.js';

const SOLD_STATUSES = ['confirmed', 'processing', 'shipped', 'delivered'];

export async function salesReport(pool, ctx, { from, to }) {
  return withTenantContext(pool, ctx, async (client) => {
    const { rows } = await client.query(
      `SELECT to_char(date_trunc('day', placed_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day,
              COUNT(*)::int AS orders,
              SUM(total_pkr)::numeric(14,2)::text AS revenue_pkr
         FROM orders
        WHERE status = ANY($1::order_status[]) AND placed_at >= $2 AND placed_at < $3
        GROUP BY 1 ORDER BY 1`,
      [SOLD_STATUSES, from, to],
    );
    const totals = await client.query(
      `SELECT COUNT(*)::int AS orders,
              COALESCE(SUM(total_pkr), 0)::numeric(14,2)::text AS revenue_pkr,
              COALESCE(AVG(total_pkr), 0)::numeric(14,2)::text AS average_order_pkr
         FROM orders
        WHERE status = ANY($1::order_status[]) AND placed_at >= $2 AND placed_at < $3`,
      [SOLD_STATUSES, from, to],
    );
    const refunds = await client.query(
      `SELECT COALESCE(SUM(amount_pkr), 0)::numeric(14,2)::text AS refunded_pkr
         FROM refunds WHERE status = 'completed' AND updated_at >= $1 AND updated_at < $2`,
      [from, to],
    );
    return {
      byDay: rows.map((r) => ({ day: r.day, orders: r.orders, revenuePkr: r.revenue_pkr })),
      totals: {
        orders: totals.rows[0].orders,
        revenuePkr: totals.rows[0].revenue_pkr,
        averageOrderPkr: totals.rows[0].average_order_pkr,
        refundedPkr: refunds.rows[0].refunded_pkr,
      },
    };
  });
}

export async function topProductsReport(pool, ctx, { from, to, limit }) {
  return withTenantContext(pool, ctx, async (client) => {
    const { rows } = await client.query(
      `SELECT oi.product_id, MAX(oi.product_name) AS product_name,
              SUM(oi.quantity)::int AS units_sold,
              SUM(oi.line_total_pkr)::numeric(14,2)::text AS revenue_pkr
         FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE o.status = ANY($1::order_status[]) AND o.placed_at >= $2 AND o.placed_at < $3
        GROUP BY oi.product_id
        ORDER BY units_sold DESC, revenue_pkr DESC
        LIMIT $4`,
      [SOLD_STATUSES, from, to, limit],
    );
    return rows.map((r) => ({
      productId: r.product_id,
      productName: r.product_name,
      unitsSold: r.units_sold,
      revenuePkr: r.revenue_pkr,
    }));
  });
}

export async function stockReport(pool, ctx, { lowOnly }) {
  return withTenantContext(pool, ctx, async (client) => {
    const { rows } = await client.query(
      `SELECT v.id AS variant_id, v.sku, v.title AS variant_title, p.name AS product_name,
              i.stock_quantity, i.reserved_quantity,
              (i.stock_quantity - i.reserved_quantity) AS available,
              i.low_stock_threshold,
              (i.stock_quantity - i.reserved_quantity) <= i.low_stock_threshold AS is_low
         FROM inventory i
         JOIN variants v ON v.id = i.variant_id
         JOIN products p ON p.id = v.product_id
        WHERE v.deleted_at IS NULL AND p.deleted_at IS NULL
          AND ($1::boolean = false OR (i.stock_quantity - i.reserved_quantity) <= i.low_stock_threshold)
        ORDER BY is_low DESC, available ASC, p.name`,
      [lowOnly],
    );
    return rows.map((r) => ({
      variantId: r.variant_id,
      sku: r.sku,
      productName: r.product_name,
      variantTitle: r.variant_title,
      stock: r.stock_quantity,
      reserved: r.reserved_quantity,
      available: r.available,
      lowStockThreshold: r.low_stock_threshold,
      isLow: r.is_low,
    }));
  });
}

export async function ordersByStatusReport(pool, ctx, { from, to }) {
  return withTenantContext(pool, ctx, async (client) => {
    const { rows } = await client.query(
      `SELECT status::text, COUNT(*)::int AS orders, COALESCE(SUM(total_pkr), 0)::numeric(14,2)::text AS value_pkr
         FROM orders WHERE placed_at >= $1 AND placed_at < $2
        GROUP BY status ORDER BY status`,
      [from, to],
    );
    return rows.map((r) => ({ status: r.status, orders: r.orders, valuePkr: r.value_pkr }));
  });
}
