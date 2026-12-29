import { releaseExpiredReservations } from '../../db/inventoryHelpers.js';
import { withTransaction } from '../../db/pool.js';
import { orderEvents } from './orders.events.js';

export const RESERVATION_EXPIRY_QUEUE = 'inventory.release-expired-reservations';
export const ABANDONED_CART_QUEUE = 'cart.handle-abandoned';

/**
 * Release expired stock reservations (T5.6).
 */
export async function runReservationExpiryJob(pool) {
  return withTransaction(pool, (client) => releaseExpiredReservations(client));
}

/**
 * Find stale non-empty carts inactive for `staleHours` and mark them notified,
 * emitting `cart.abandoned` for M6 notifications (T5.6).
 */
export async function runAbandonedCartJob(pool, { staleHours = 24 } = {}) {
  const { rows } = await pool.query(
    `WITH candidates AS (
       SELECT c.id, c.tenant_id, c.store_id, c.user_id, c.guest_token
       FROM carts c
       WHERE c.abandoned_notified_at IS NULL
         AND c.updated_at <= NOW() - ($1 || ' hours')::interval
         AND EXISTS (SELECT 1 FROM cart_items ci WHERE ci.cart_id = c.id)
       LIMIT 100
     )
     UPDATE carts c
     SET abandoned_notified_at = NOW(), updated_at = NOW()
     FROM candidates cand
     WHERE c.id = cand.id
     RETURNING c.id, c.tenant_id, c.store_id, c.user_id, c.guest_token`,
    [String(staleHours)],
  );

  for (const cart of rows) {
    orderEvents.emit('cart.abandoned', {
      cartId: cart.id,
      tenantId: cart.tenant_id,
      storeId: cart.store_id,
      userId: cart.user_id,
    });
  }

  return { abandonedCount: rows.length, carts: rows };
}

/**
 * Register M5 scheduled jobs on M2's pg-boss JobQueue (T5.6).
 */
export async function registerM5Jobs(jobQueue, pool) {
  await jobQueue.ensureQueue(RESERVATION_EXPIRY_QUEUE);
  await jobQueue.ensureQueue(ABANDONED_CART_QUEUE);

  await jobQueue.work(RESERVATION_EXPIRY_QUEUE, async () => {
    return runReservationExpiryJob(pool);
  });

  await jobQueue.work(ABANDONED_CART_QUEUE, async (job) => {
    const staleHours = job?.data?.staleHours ?? 24;
    return runAbandonedCartJob(pool, { staleHours });
  });

  if (typeof jobQueue.schedule === 'function') {
    await jobQueue.schedule(RESERVATION_EXPIRY_QUEUE, '*/5 * * * *', {});
    await jobQueue.schedule(ABANDONED_CART_QUEUE, '0 * * * *', { staleHours: 24 });
  }
}
