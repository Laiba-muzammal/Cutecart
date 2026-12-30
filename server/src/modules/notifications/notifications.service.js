/**
 * Notifications service (T7.1).
 *
 * notify() saves one in-app message (shown at once) and one email row (status `pending`),
 * then tries to send the email. If the provider fails, the row keeps `pending` with
 * attempts + last_error, and the retry job (deliverPendingEmails) tries again later.
 * After MAX_ATTEMPTS failures the row becomes `failed`.
 */
import { withTenantContext } from '../../db/pool.js';
import { httpError, storeSystemContext } from '../payments/payments.http.js';
import { renderTemplate } from './templates.js';

export const MAX_EMAIL_ATTEMPTS = 3;
const WORKER_CONTEXT = { role: 'platform_admin' }; // background worker only, never used for a request

export async function notify(
  pool,
  mailer,
  { userId, tenantId, storeId, template, payload, channels = ['in_app', 'email'] },
) {
  const rendered = renderTemplate(template, payload);
  const ctx = storeSystemContext(tenantId, storeId);
  const rows = await withTenantContext(pool, ctx, async (client) => {
    const created = [];
    for (const channel of channels) {
      const { rows: inserted } = await client.query(
        `INSERT INTO notifications (tenant_id, store_id, user_id, channel, template, subject, payload, status, sent_at)
         VALUES ($1, $2, $3, $4::notification_channel, $5, $6, $7, $8::notification_status,
                 CASE WHEN $8::notification_status = 'sent' THEN NOW() END)
         RETURNING *`,
        [
          tenantId,
          storeId,
          userId,
          channel,
          template,
          rendered.subject,
          JSON.stringify(payload || {}),
          channel === 'in_app' ? 'sent' : 'pending',
        ],
      );
      created.push(inserted[0]);
    }
    return created;
  });

  for (const row of rows.filter((r) => r.channel === 'email')) {
    await attemptEmail(pool, mailer, row, ctx);
  }
  return rows;
}
/**
 * Queue an authentication email without creating an in-app notification.
 * Uses platform context because auth emails are not tied to a store.
 */
export async function sendAuthEmail(pool, mailer, { userId, template, payload }) {
  const rendered = renderTemplate(template, payload);

  const row = await withTenantContext(pool, WORKER_CONTEXT, async (client) => {
    const { rows } = await client.query(
      `INSERT INTO notifications
         (tenant_id, store_id, user_id, channel, template, subject, payload, status)
       VALUES (NULL, NULL, $1, 'email'::notification_channel, $2, $3, $4, 'pending')
       RETURNING *`,
      [userId, template, rendered.subject, JSON.stringify(payload || {})],
    );
    return rows[0];
  });

  await attemptEmail(pool, mailer, row, WORKER_CONTEXT);
  return row;
}
/** One delivery attempt. Never throws: failures are recorded on the row. */
async function attemptEmail(pool, mailer, row, ctx) {
  const user = await pool.query(
    `SELECT email, full_name FROM users WHERE id = $1 AND deleted_at IS NULL`,
    [row.user_id],
  );
  let error = null;
  if (!user.rows[0]) {
    error = 'Recipient not found';
  } else {
    try {
      const rendered = renderTemplate(row.template, row.payload);
      await mailer.send({ to: user.rows[0].email, toName: user.rows[0].full_name, ...rendered });
    } catch (err) {
      error = String(err.message || err).slice(0, 500);
    }
  }
  await withTenantContext(pool, ctx, (client) =>
    client.query(
      `UPDATE notifications
          SET attempts = attempts + 1,
              status = CASE WHEN $2::text IS NULL THEN 'sent'::notification_status
                            WHEN attempts + 1 >= $3 THEN 'failed'::notification_status
                            ELSE 'pending'::notification_status END,
              sent_at = CASE WHEN $2::text IS NULL THEN NOW() ELSE sent_at END,
              last_error = $2
        WHERE id = $1`,
      [row.id, error, MAX_EMAIL_ATTEMPTS],
    ),
  );
  return !error;
}

/** Retry job: sends emails that are still pending. Returns counts. */
export async function deliverPendingEmails(pool, mailer, { limit = 50 } = {}) {
  const pending = await withTenantContext(pool, WORKER_CONTEXT, async (client) => {
    const { rows } = await client.query(
      `SELECT * FROM notifications
        WHERE channel = 'email' AND status = 'pending' AND attempts < $1
        ORDER BY created_at LIMIT $2`,
      [MAX_EMAIL_ATTEMPTS, limit],
    );
    return rows;
  });
  let sent = 0;
  for (const row of pending) {
    if (await attemptEmail(pool, mailer, row, WORKER_CONTEXT)) sent += 1;
  }
  return { checked: pending.length, sent, stillPending: pending.length - sent };
}

/** In-app inbox for the logged-in user. */
export async function listInbox(pool, ctx, { unreadOnly, page, pageSize }) {
  return withTenantContext(pool, ctx, async (client) => {
    const where = `WHERE user_id = $1 AND channel = 'in_app' ${unreadOnly ? 'AND read_at IS NULL' : ''}`;
    const count = await client.query(
      `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE read_at IS NULL)::int AS unread FROM notifications WHERE user_id = $1 AND channel = 'in_app'`,
      [ctx.userId],
    );
    const { rows } = await client.query(
      `SELECT id, template, subject, payload, status, read_at, created_at FROM notifications ${where}
        ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      [ctx.userId, pageSize, (page - 1) * pageSize],
    );
    return {
      rows,
      total: unreadOnly ? count.rows[0].unread : count.rows[0].total,
      unread: count.rows[0].unread,
    };
  });
}

export async function markRead(pool, ctx, notificationId) {
  return withTenantContext(pool, ctx, async (client) => {
    const { rows } = await client.query(
      `UPDATE notifications SET status = 'read', read_at = COALESCE(read_at, NOW())
        WHERE id = $1 AND user_id = $2 AND channel = 'in_app' RETURNING id, read_at`,
      [notificationId, ctx.userId],
    );
    if (!rows[0]) throw httpError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found');
    return rows[0];
  });
}

export async function markAllRead(pool, ctx) {
  return withTenantContext(pool, ctx, async (client) => {
    const { rowCount } = await client.query(
      `UPDATE notifications SET status = 'read', read_at = NOW()
        WHERE user_id = $1 AND channel = 'in_app' AND read_at IS NULL`,
      [ctx.userId],
    );
    return { updated: rowCount };
  });
}
