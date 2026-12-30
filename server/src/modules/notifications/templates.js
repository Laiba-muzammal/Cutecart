/**
 * Notification templates (T7.1). Each returns { subject, text, html }.
 * All user-supplied values are HTML-escaped before they go into the HTML body.
 */

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const layout = (heading, paragraphs) =>
  `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#333">` +
  `<h2 style="color:#d6336c">${escapeHtml(heading)}</h2>` +
  paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('') +
  `<p style="font-size:12px;color:#888">CuteCart, stationery from independent stores.</p></div>`;

function build(subject, heading, paragraphs) {
  return {
    subject,
    text: [heading, '', ...paragraphs].join('\n'),
    html: layout(heading, paragraphs),
  };
}
function buildActionEmail(subject, heading, message, actionUrl, actionLabel) {
  const safeUrl = escapeHtml(actionUrl);
  const safeLabel = escapeHtml(actionLabel);

  return {
    subject,
    text: `${heading}\n\n${message}\n\n${actionLabel}: ${actionUrl}\n\nIf you did not request this, you can ignore this email.`,
    html:
      `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#333">` +
      `<h2 style="color:#d6336c">${escapeHtml(heading)}</h2>` +
      `<p>${escapeHtml(message)}</p>` +
      `<p><a href="${safeUrl}" style="display:inline-block;background:#d6336c;color:white;padding:12px 20px;text-decoration:none;border-radius:6px">${safeLabel}</a></p>` +
      `<p>If you did not request this, you can ignore this email.</p>` +
      `<p style="font-size:12px;color:#888">CuteCart, stationery from independent stores.</p></div>`,
  };
}

export const TEMPLATES = {
  password_reset: (p) =>
    buildActionEmail(
      'Reset your CuteCart password',
      'Password reset requested',
      'Use the link below to reset your CuteCart password. This link expires in 30 minutes.',
      p.actionUrl,
      'Reset password',
    ),

  email_verification: (p) =>
    buildActionEmail(
      'Verify your CuteCart email',
      'Verify your email address',
      'Please verify your email address using the link below. This link expires in 24 hours.',
      p.actionUrl,
      'Verify email',
    ),
  payment_completed: (p) =>
    build(`Payment received for order ${p.orderNumber}`, 'Thank you, your payment is confirmed', [
      `We received PKR ${p.amountPkr} for order ${p.orderNumber}.`,
      'The store will start packing your order soon.',
    ]),
  payment_failed: (p) =>
    build(`Payment failed for order ${p.orderNumber}`, 'Your payment did not go through', [
      `Order ${p.orderNumber} has not been charged.`,
      'You can try again from your orders page, or choose cash on delivery.',
    ]),
  shipment_shipped: (p) =>
    build(`Order ${p.orderNumber} is on its way`, 'Your order has shipped', [
      `Tracking number: ${p.trackingNumber || 'will be shared soon'}.`,
    ]),
  shipment_delivered: (p) =>
    build(`Order ${p.orderNumber} was delivered`, 'Your order has arrived', [
      'We hope you love it. You can leave a review from your orders page.',
    ]),
  refund_completed: (p) =>
    build(`Refund for order ${p.orderNumber}`, 'Your refund is complete', [
      `PKR ${p.amountPkr} has been refunded for order ${p.orderNumber}.`,
    ]),
  stock_low: (p) =>
    build(`Low stock: ${p.sku || 'a product'}`, 'A product is running low', [
      `${p.productName || p.sku || 'A variant'} has ${p.available ?? 'few'} left (alert level ${p.threshold ?? '-'}).`,
      'Restock it from your seller dashboard.',
    ]),
  order_placed: (p) =>
    build(`Order ${p.orderNumber} received`, 'Thank you for your order', [
      `We received order ${p.orderNumber} for PKR ${p.totalPkr}.`,
      'Complete payment to confirm your order.',
    ]),
  order_confirmed: (p) =>
    build(`Order ${p.orderNumber} confirmed`, 'Your order is confirmed', [
      `Order ${p.orderNumber} (PKR ${p.totalPkr}) is confirmed and will be packed soon.`,
    ]),
  order_cancelled: (p) =>
    build(`Order ${p.orderNumber} cancelled`, 'Your order has been cancelled', [
      `Order ${p.orderNumber} has been cancelled and any reserved stock was released.`,
    ]),
};

export function renderTemplate(name, payload) {
  const template = TEMPLATES[name];
  if (!template) throw new Error(`Unknown notification template "${name}"`);
  return template(payload || {});
}
