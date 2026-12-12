/**
 * Email senders (T7.1).
 * - mailpit: local development. Uses Mailpit's HTTP send API, so no SMTP package is needed.
 *   Run Mailpit and set MAILPIT_URL=http://localhost:8025. Open the same URL to read the emails.
 * - log: default when MAILPIT_URL is not set. Prints a one-line summary (never the full body).
 * A real provider (for staging/production) can be added here with the same send() shape.
 */

export function createMailpitMailer({
  baseUrl,
  from = { Email: 'no-reply@cutecart.pk', Name: 'CuteCart' },
  fetchImpl = fetch,
}) {
  return {
    name: 'mailpit',
    async send({ to, toName, subject, text, html }) {
      const res = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/api/v1/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          From: from,
          To: [{ Email: to, Name: toName || '' }],
          Subject: subject,
          Text: text,
          HTML: html,
        }),
      });
      if (!res.ok) throw new Error(`Mailpit responded ${res.status}`);
      return { accepted: true };
    },
  };
}

export function createLogMailer({ logger = console } = {}) {
  return {
    name: 'log',
    async send({ to, subject }) {
      logger.info?.(`[mail:log] to=${to} subject="${subject}"`);
      return { accepted: true };
    },
  };
}

export function createMailer(env = process.env) {
  if (env.MAILPIT_URL) return createMailpitMailer({ baseUrl: env.MAILPIT_URL });
  return createLogMailer();
}
