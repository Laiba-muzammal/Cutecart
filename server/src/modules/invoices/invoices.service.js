/**
 * Invoices (T6.6): one PDF per order with items, discount, shipping and tax.
 * All amounts are read from the order as stored (M5 calculates them on the server at checkout),
 * so the invoice always matches what the customer was charged.
 */
import { withTenantContext } from '../../db/pool.js';
import { httpError } from '../payments/payments.http.js';
import { buildPdf } from './pdf.js';

const INVOICEABLE = ['confirmed', 'processing', 'shipped', 'delivered', 'returned'];

export async function loadInvoiceData(pool, ctx, orderId) {
  return withTenantContext(pool, ctx, async (client) => {
    const orderRes = await client.query(
      `SELECT o.*, s.name AS store_name, s.city AS store_city
         FROM orders o JOIN stores s ON s.id = o.store_id
        WHERE o.id = $1`,
      [orderId],
    );
    const order = orderRes.rows[0];
    if (!order) throw httpError(404, 'ORDER_NOT_FOUND', 'Order not found');
    if (!INVOICEABLE.includes(order.status)) {
      throw httpError(
        409,
        'INVOICE_NOT_READY',
        'An invoice is available once the order is confirmed',
      );
    }
    const items = await client.query(
      `SELECT product_name, variant_sku, unit_price_pkr, quantity, line_total_pkr
         FROM order_items WHERE order_id = $1 ORDER BY created_at, product_name`,
      [orderId],
    );
    const payment = await client.query(
      `SELECT method, status FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [orderId],
    );
    return { order, items: items.rows, payment: payment.rows[0] || null };
  });
}

const money = (v) =>
  `PKR ${Number(v).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pad = (text, width) =>
  String(text).length > width ? `${String(text).slice(0, width - 3)}...` : String(text);

export function renderInvoicePdf({ order, items, payment }) {
  const address = order.shipping_address || {};
  const lines = [
    { text: 'CuteCart', bold: true, size: 20 },
    { text: `Sold by: ${order.store_name}${order.store_city ? `, ${order.store_city}` : ''}` },
    { text: 'TAX INVOICE', bold: true, size: 14, gap: 10 },
    { text: `Invoice no: INV-${order.order_number}` },
    { text: `Order no: ${order.order_number}` },
    { text: `Order date: ${new Date(order.placed_at).toISOString().slice(0, 10)}` },
    {
      text: `Payment: ${payment ? `${payment.method === 'cod' ? 'Cash on delivery' : 'Online'} (${payment.status})` : 'Not paid'}`,
    },
    { text: 'Ship to', bold: true, gap: 10 },
    {
      text:
        [address.name || address.recipientName, address.line1, address.city]
          .filter(Boolean)
          .join(', ') || '-',
    },
    { text: 'Item', bold: true, gap: 12 },
  ];
  // Column headers drawn on the same baseline using x offsets.
  lines.push(
    { text: 'Qty', bold: true, x: 330, gap: -16 },
    { text: 'Unit', bold: true, x: 380, gap: -16 },
    { text: 'Total', bold: true, x: 470, gap: -16 },
  );
  for (const item of items) {
    lines.push(
      { text: pad(`${item.product_name} (${item.variant_sku})`, 48) },
      { text: String(item.quantity), x: 330, gap: -16 },
      { text: money(item.unit_price_pkr), x: 380, gap: -16 },
      { text: money(item.line_total_pkr), x: 470, gap: -16 },
    );
  }
  const totals = [
    ['Subtotal', order.subtotal_pkr],
    ['Discount', `-${order.discount_pkr}`],
    ['Shipping', order.shipping_pkr],
    ['Tax', order.tax_pkr],
  ];
  lines.push({ text: '', gap: 6 });
  for (const [label, value] of totals) {
    lines.push({ text: label, x: 380 }, { text: money(value), x: 470, gap: -16 });
  }
  lines.push(
    { text: 'Total', bold: true, x: 380, gap: 4 },
    { text: money(order.total_pkr), bold: true, x: 470, gap: -16 },
  );
  lines.push({
    text: 'All amounts in Pakistani Rupees (PKR). Thank you for shopping with CuteCart.',
    size: 9,
    gap: 24,
  });
  return buildPdf(lines, { title: `Invoice ${order.order_number}` });
}
