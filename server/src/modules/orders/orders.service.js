import { randomBytes } from 'node:crypto';
import { decrementStockAtomically } from '../../db/inventoryHelpers.js';
import { withTenantContext } from '../../db/pool.js';
import { formatPaisa, toPaisa } from '../cart/cart.service.js';
import { evaluateCouponRow } from '../coupons/coupons.service.js';
import { orderEvents } from './orders.events.js';
import { assertOrderTransition } from './orderStateMachine.js';

export function calculateShippingPaisa(shippingMethod, subtotalPaisa) {
  if (shippingMethod === 'pickup') return 0;
  if (shippingMethod === 'express') return 50000; // Rs. 500.00
  return subtotalPaisa >= 300000 ? 0 : 25000; // Free >= Rs. 3000, else Rs. 250.00
}

function generateOrderNumber() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = randomBytes(3).toString('hex').toUpperCase();
  return `CC-${datePart}-${randPart}`;
}

function mapOrder(row, items = [], statusHistory = [], payment = null, shipment = null) {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    storeId: row.store_id,
    storeName: row.store_name || null,
    userId: row.user_id,
    orderNumber: row.order_number,
    status: row.status,
    subtotalPkr: String(row.subtotal_pkr),
    discountPkr: String(row.discount_pkr),
    shippingPkr: String(row.shipping_pkr),
    taxPkr: String(row.tax_pkr),
    totalPkr: String(row.total_pkr),
    currency: row.currency,
    shippingAddress: row.shipping_address,
    shippingMethod: row.shipping_method,
    notes: row.notes,
    placedAt: row.placed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    payment: payment
      ? {
          id: payment.id,
          method: payment.method,
          provider: payment.provider,
          status: payment.status,
          amountPkr: String(payment.amount_pkr),
          failureReason: payment.failure_reason ?? null,
          verifiedAt: payment.verified_at,
        }
      : null,
    shipment: shipment
      ? {
          id: shipment.id,
          carrier: shipment.carrier,
          trackingNumber: shipment.tracking_number,
          status: shipment.status,
          shippedAt: shipment.shipped_at,
          deliveredAt: shipment.delivered_at,
          estimatedDeliveryAt: shipment.estimated_delivery_at,
        }
      : null,
    items: items.map((item) => ({
      id: item.id,
      productId: item.product_id,
      variantId: item.variant_id,
      productName: item.product_name,
      variantSku: item.variant_sku,
      unitPricePkr: String(item.unit_price_pkr),
      quantity: item.quantity,
      lineTotalPkr: String(item.line_total_pkr),
      currency: item.currency,
      customOptions: item.custom_options || {},
    })),
    statusHistory: statusHistory.map((h) => ({
      id: h.id,
      fromStatus: h.from_status,
      toStatus: h.to_status,
      changedBy: h.changed_by,
      reason: h.reason,
      createdAt: h.created_at,
    })),
  };
}

async function loadOrderGraph(clientOrPool, orderId) {
  const { rows: orderRows } = await clientOrPool.query(
    `SELECT o.*, s.name AS store_name
     FROM orders o
     LEFT JOIN stores s ON s.id = o.store_id
     WHERE o.id = $1`,
    [orderId],
  );
  if (orderRows.length === 0) return null;

  const [itemRes, historyRes, paymentRes, shipmentRes] = await Promise.all([
    clientOrPool.query(`SELECT * FROM order_items WHERE order_id = $1 ORDER BY created_at ASC`, [
      orderId,
    ]),
    clientOrPool.query(
      `SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY created_at ASC`,
      [orderId],
    ),
    clientOrPool.query(
      `SELECT id, method, provider, status, amount_pkr, failure_reason, verified_at
       FROM payments
       WHERE order_id = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [orderId],
    ),
    clientOrPool.query(
      `SELECT id, carrier, tracking_number, status, shipped_at, delivered_at, estimated_delivery_at
       FROM shipments
       WHERE order_id = $1 AND status <> 'failed'
       ORDER BY created_at DESC
       LIMIT 1`,
      [orderId],
    ),
  ]);

  return mapOrder(
    orderRows[0],
    itemRes.rows,
    historyRes.rows,
    paymentRes.rows[0] || null,
    shipmentRes.rows[0] || null,
  );
}

async function setOrderTenantContext(client, { tenantId, storeId, userId }) {
  await client.query(
    `SELECT
       set_config('app.current_tenant_id', $1, true),
       set_config('app.current_store_id', $2, true),
       set_config('app.current_user_id', $3, true),
       set_config('app.current_guest_token', '', true),
       set_config('app.current_role', 'seller', true)`,
    [tenantId, storeId, userId],
  );
}

/**
 * Checkout & atomic order creation (T5.2 & T5.3).
 * - Server calculates all prices, discounts, shipping, and totals in paisa.
 * - Uses Idempotency-Key per (store_id, user_id, idempotency_key) to prevent double orders.
 * - Creates order, decrements stock atomically, writes status history, and clears cart in one transaction.
 */
export async function checkout(pool, user, payload, idempotencyKey) {
  if (!idempotencyKey || String(idempotencyKey).trim().length < 8) {
    const err = new Error('Idempotency-Key header (min 8 chars) is required for checkout');
    err.status = 400;
    err.code = 'IDEMPOTENCY_KEY_REQUIRED';
    throw err;
  }

  const key = String(idempotencyKey).trim();

  // Resolve target storeId if not explicitly provided
  let targetStoreId = payload.storeId || null;
  if (!targetStoreId) {
    const { rows: userCarts } = await withTenantContext(pool, user, (client) =>
      client.query(
        `SELECT DISTINCT c.store_id
       FROM carts c
       JOIN cart_items ci ON ci.cart_id = c.id
       WHERE c.user_id = $1 AND c.expires_at > NOW()`,
        [user.id],
      ),
    );
    if (userCarts.length === 0) {
      const err = new Error('Your cart is empty');
      err.status = 400;
      err.code = 'EMPTY_CART';
      throw err;
    }
    if (userCarts.length > 1) {
      const err = new Error('You have items from multiple stores. Please pass storeId to checkout one store at a time.');
      err.status = 400;
      err.code = 'STORE_ID_REQUIRED';
      throw err;
    }
    targetStoreId = userCarts[0].store_id;
  }

  // Fast idempotency check before opening a write transaction
  const { rows: existingOrderRows } = await withTenantContext(pool, user, (client) =>
    client.query(
      `SELECT id FROM orders WHERE store_id = $1 AND user_id = $2 AND idempotency_key = $3`,
      [targetStoreId, user.id, key],
    ),
  );
  if (existingOrderRows.length > 0) {
    const existingOrder = await withTenantContext(pool, user, (client) =>
      loadOrderGraph(client, existingOrderRows[0].id),
    );
    return { order: existingOrder, idempotentReplay: true };
  }

  const order = await withTenantContext(pool, user, async (client) => {
    // Re-check inside transaction in case of concurrent double-click race
    const { rows: raceCheck } = await client.query(
      `SELECT id FROM orders WHERE store_id = $1 AND user_id = $2 AND idempotency_key = $3`,
      [targetStoreId, user.id, key],
    );
    if (raceCheck.length > 0) {
      return { replayId: raceCheck[0].id };
    }

    // 1. Resolve shipping address
    let resolvedAddress = payload.shippingAddress || null;
    if (payload.addressId) {
      const { rows: addrRows } = await client.query(
        `SELECT recipient_name, phone, line1, line2, city, province, postal_code, country
         FROM addresses WHERE id = $1 AND user_id = $2`,
        [payload.addressId, user.id],
      );
      if (addrRows.length === 0) {
        const err = new Error('Saved shipping address not found');
        err.status = 404;
        err.code = 'ADDRESS_NOT_FOUND';
        throw err;
      }
      const a = addrRows[0];
      resolvedAddress = {
        recipientName: a.recipient_name,
        phone: a.phone,
        line1: a.line1,
        line2: a.line2,
        city: a.city,
        province: a.province,
        postalCode: a.postal_code,
        country: a.country,
      };
    }

    // 2. Load cart & live DB prices
    const { rows: cartRows } = await client.query(
      `SELECT id, tenant_id, store_id FROM carts WHERE store_id = $1 AND user_id = $2 FOR UPDATE`,
      [targetStoreId, user.id],
    );
    if (cartRows.length === 0) {
      const { rows: replayRows } = await client.query(
        `SELECT id FROM orders WHERE store_id = $1 AND user_id = $2 AND idempotency_key = $3`,
        [targetStoreId, user.id, key],
      );
      if (replayRows.length > 0) {
        return { replayId: replayRows[0].id };
      }

      const err = new Error('Your cart for this store is empty');
      err.status = 400;
      err.code = 'EMPTY_CART';
      throw err;
    }
    const cart = cartRows[0];

    await setOrderTenantContext(client, {
      tenantId: cart.tenant_id,
      storeId: cart.store_id,
      userId: user.id,
    });

    const { rows: cartItems } = await client.query(
      `SELECT
         ci.id AS cart_item_id,
         ci.variant_id,
         ci.quantity,
         ci.custom_options,
         v.sku,
         v.title AS variant_title,
         v.price_pkr,
         v.is_active AS variant_active,
         p.id AS product_id,
         p.name AS product_name,
         p.status AS product_status,
         s.status AS store_status
       FROM cart_items ci
       JOIN variants v ON v.id = ci.variant_id
       JOIN products p ON p.id = v.product_id
       JOIN stores s ON s.id = v.store_id AND s.id = $2::uuid
       WHERE ci.cart_id = $1
       ORDER BY ci.created_at ASC`,
      [cart.id, cart.store_id],
    );

    if (cartItems.length === 0) {
      const err = new Error('Your cart for this store is empty');
      err.status = 400;
      err.code = 'EMPTY_CART';
      throw err;
    }

    let subtotalPaisa = 0;
    const preparedLines = [];
    for (const item of cartItems) {
      if (!item.variant_active || item.product_status !== 'published' || item.store_status !== 'active') {
        const err = new Error(`Product "${item.product_name}" is no longer available`);
        err.status = 409;
        err.code = 'PRODUCT_UNAVAILABLE';
        throw err;
      }

      const unitPaisa = toPaisa(item.price_pkr);
      const linePaisa = unitPaisa * item.quantity;
      subtotalPaisa += linePaisa;
      preparedLines.push({
        productId: item.product_id,
        variantId: item.variant_id,
        productName: item.variant_title ? `${item.product_name} (${item.variant_title})` : item.product_name,
        variantSku: item.sku,
        unitPricePkr: formatPaisa(unitPaisa),
        quantity: item.quantity,
        lineTotalPkr: formatPaisa(linePaisa),
        customOptions: item.custom_options || {},
      });
    }

    // 3. Apply coupon if provided
    let couponId = null;
    let discountPaisa = 0;
    if (payload.couponCode) {
      const { rows: couponRows } = await client.query(
        `SELECT * FROM coupons WHERE store_id = $1 AND UPPER(code) = UPPER(TRIM($2)) FOR UPDATE`,
        [cart.store_id, payload.couponCode],
      );
      if (couponRows.length === 0) {
        const err = new Error('Coupon code not found for this store');
        err.status = 400;
        err.code = 'INVALID_COUPON';
        throw err;
      }
      const coupon = couponRows[0];
      const evalResult = evaluateCouponRow(coupon, subtotalPaisa);
      if (!evalResult.valid) {
        const err = new Error(evalResult.reason);
        err.status = 400;
        err.code = 'INVALID_COUPON';
        throw err;
      }
      couponId = coupon.id;
      discountPaisa = evalResult.discountPaisa;

      await client.query(
        `UPDATE coupons SET used_count = used_count + 1, updated_at = NOW() WHERE id = $1`,
        [couponId],
      );
    }

    // 4. Calculate shipping, tax & total
    const shippingPaisa = calculateShippingPaisa(payload.shippingMethod || 'standard', subtotalPaisa);
    const taxPaisa = 0;
    const totalPaisa = subtotalPaisa - discountPaisa + shippingPaisa + taxPaisa;

    // 5. Atomically decrement stock for every line item (all or nothing)
    for (const line of preparedLines) {
      const dec = await decrementStockAtomically(client, {
        tenantId: cart.tenant_id,
        storeId: cart.store_id,
        variantId: line.variantId,
        quantity: line.quantity,
      });
      if (!dec.success) {
        const err = new Error(`Insufficient stock for "${line.productName}"`);
        err.status = 409;
        err.code = 'INSUFFICIENT_STOCK';
        throw err;
      }
    }

    // 6. Insert order, order_items, and initial status history
    const initialStatus = payload.paymentMethod === 'cod' ? 'confirmed' : 'pending_payment';
    const orderNumber = generateOrderNumber();

    const { rows: insertedOrderRows } = await client.query(
      `INSERT INTO orders (
         tenant_id, store_id, user_id, coupon_id, order_number, idempotency_key,
         status, subtotal_pkr, discount_pkr, shipping_pkr, tax_pkr, total_pkr,
         currency, shipping_address, shipping_method, notes
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'PKR', $13, $14, $15)
       RETURNING id`,
      [
        cart.tenant_id,
        cart.store_id,
        user.id,
        couponId,
        orderNumber,
        key,
        initialStatus,
        formatPaisa(subtotalPaisa),
        formatPaisa(discountPaisa),
        formatPaisa(shippingPaisa),
        formatPaisa(taxPaisa),
        formatPaisa(totalPaisa),
        JSON.stringify(resolvedAddress),
        payload.shippingMethod || 'standard',
        payload.notes || null,
      ],
    );
    const orderId = insertedOrderRows[0].id;

    for (const line of preparedLines) {
      await client.query(
        `INSERT INTO order_items (
           tenant_id, store_id, order_id, product_id, variant_id,
           product_name, variant_sku, unit_price_pkr, quantity, line_total_pkr, currency, custom_options
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'PKR', $11)`,
        [
          cart.tenant_id,
          cart.store_id,
          orderId,
          line.productId,
          line.variantId,
          line.productName,
          line.variantSku,
          line.unitPricePkr,
          line.quantity,
          line.lineTotalPkr,
          JSON.stringify(line.customOptions),
        ],
      );
    }

    await client.query(
      `INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, changed_by, reason)
       VALUES ($1, $2, $3, NULL, $4, $5, $6)`,
      [
        cart.tenant_id,
        cart.store_id,
        orderId,
        initialStatus,
        user.id,
        payload.paymentMethod === 'cod' ? 'Order placed with Cash on Delivery' : 'Order placed awaiting payment',
      ],
    );

    // Record pending COD payment so M6 fulfillment (complete on delivery) and returns work end-to-end
    if (payload.paymentMethod === 'cod') {
      await client.query(
        `INSERT INTO payments (tenant_id, store_id, order_id, provider, method, status, amount_pkr, currency)
         VALUES ($1, $2, $3, 'cod', 'cod', 'pending', $4, 'PKR')`,
        [cart.tenant_id, cart.store_id, orderId, formatPaisa(totalPaisa)],
      );
    }

    // 7. Clear cart for this store
    await client.query(`DELETE FROM cart_items WHERE cart_id = $1`, [cart.id]);
    await client.query(`DELETE FROM carts WHERE id = $1`, [cart.id]);

    return { createdOrderId: orderId };
  });

  if (order.replayId) {
    const existingOrder = await withTenantContext(pool, user, (client) =>
      loadOrderGraph(client, order.replayId),
    );
    return { order: existingOrder, idempotentReplay: true };
  }

  const createdOrder = await withTenantContext(pool, user, (client) =>
    loadOrderGraph(client, order.createdOrderId),
  );
  orderEvents.emit('order.placed', createdOrder);
  if (createdOrder.status === 'confirmed') {
    orderEvents.emit('order.confirmed', createdOrder);
  }
  return { order: createdOrder, idempotentReplay: false };
}

function buildOrderAccessFilter(user, startIndex = 1) {
  if (user.role === 'platform_admin') {
    return { clause: '1=1', params: [] };
  }
  if (user.role === 'seller' || user.role === 'staff') {
    return { clause: `o.store_id = $${startIndex}`, params: [user.storeId] };
  }
  return { clause: `o.user_id = $${startIndex}`, params: [user.id] };
}

export async function listOrders(pool, user, { page = 1, pageSize = 20, status = null } = {}) {
  return withTenantContext(pool, user, async (client) => {
    const access = buildOrderAccessFilter(user, 1);
    const params = [...access.params];
    const filters = [access.clause];

    if (status) {
      params.push(status);
      filters.push(`o.status = $${params.length}`);
    }

    const whereSql = `WHERE ${filters.join(' AND ')}`;
    const { rows: countRows } = await client.query(
      `SELECT COUNT(*)::int AS total FROM orders o ${whereSql}`,
      params,
    );
    const total = countRows[0]?.total || 0;

    const offset = (page - 1) * pageSize;
    const listParams = [...params, pageSize, offset];

    const { rows } = await client.query(
      `SELECT o.*, s.name AS store_name
       FROM orders o
       LEFT JOIN stores s ON s.id = o.store_id
       ${whereSql}
       ORDER BY o.placed_at DESC
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams,
    );

    const items = rows.map((row) => mapOrder(row));
    return {
      items,
      meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    };
  });
}

export async function getOrderById(pool, user, orderId) {
  return withTenantContext(pool, user, async (client) => {
    const access = buildOrderAccessFilter(user, 2);
    const { rows } = await client.query(
      `SELECT o.id FROM orders o WHERE o.id = $1 AND ${access.clause}`,
      [orderId, ...access.params],
    );
    if (rows.length === 0) return null;
    return loadOrderGraph(client, orderId);
  });
}

export async function getOrderHistory(pool, user, orderId) {
  const order = await getOrderById(pool, user, orderId);
  if (!order) return null;
  return order.statusHistory;
}

export async function cancelOrder(pool, user, orderId, reason = 'Cancelled by customer') {
  const access = buildOrderAccessFilter(user, 2);

  const updatedId = await withTenantContext(pool, user, async (client) => {
    const { rows } = await client.query(
      `SELECT o.* FROM orders o WHERE o.id = $1 AND ${access.clause} FOR UPDATE`,
      [orderId, ...access.params],
    );
    if (rows.length === 0) return null;

    const order = rows[0];
    assertOrderTransition(order.status, 'cancelled');
    await setOrderTenantContext(client, {
      tenantId: order.tenant_id,
      storeId: order.store_id,
      userId: user.id,
    });

    const { rows: orderItems } = await client.query(
      `SELECT variant_id, quantity FROM order_items WHERE order_id = $1`,
      [order.id],
    );

    for (const item of orderItems) {
      await client.query(
        `UPDATE inventory
         SET stock_quantity = stock_quantity + $1, updated_at = NOW()
         WHERE tenant_id = $2 AND store_id = $3 AND variant_id = $4`,
        [item.quantity, order.tenant_id, order.store_id, item.variant_id],
      );
    }

    await client.query(`UPDATE orders SET status = 'cancelled', updated_at = NOW() WHERE id = $1`, [order.id]);
    await client.query(
      `INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, changed_by, reason)
       VALUES ($1, $2, $3, $4, 'cancelled', $5, $6)`,
      [order.tenant_id, order.store_id, order.id, order.status, user.id, reason || 'Cancelled'],
    );

    return order.id;
  });

  if (!updatedId) return null;
  const cancelledOrder = await withTenantContext(pool, user, (client) => loadOrderGraph(client, updatedId));
  orderEvents.emit('order.cancelled', cancelledOrder);
  return cancelledOrder;
}

export async function updateOrderStatus(pool, user, orderId, toStatus, reason = null) {
  if (toStatus === 'cancelled') {
    return cancelOrder(pool, user, orderId, reason || 'Cancelled by staff');
  }

  const access = buildOrderAccessFilter(user, 2);
  const updatedId = await withTenantContext(pool, user, async (client) => {
    const { rows } = await client.query(
      `SELECT o.* FROM orders o WHERE o.id = $1 AND ${access.clause} FOR UPDATE`,
      [orderId, ...access.params],
    );
    if (rows.length === 0) return null;

    const order = rows[0];
    assertOrderTransition(order.status, toStatus);
    await setOrderTenantContext(client, {
      tenantId: order.tenant_id,
      storeId: order.store_id,
      userId: user.id,
    });

    await client.query(`UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2`, [toStatus, order.id]);
    await client.query(
      `INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, changed_by, reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [order.tenant_id, order.store_id, order.id, order.status, toStatus, user.id, reason],
    );

    return order.id;
  });

  if (!updatedId) return null;
  const updatedOrder = await withTenantContext(pool, user, (client) => loadOrderGraph(client, updatedId));
  orderEvents.emit('order.status_changed', updatedOrder);
  if (toStatus === 'confirmed') {
    orderEvents.emit('order.confirmed', updatedOrder);
  }
  return updatedOrder;
}
