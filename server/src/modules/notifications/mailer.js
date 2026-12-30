/**
 * Email senders (T7.1).
 * - mailpit: local development.
 * - resend: production email delivery through Resend's HTTP API.
 * - log: development fallback only.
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

export function createResendMailer({ apiKey, from, fetchImpl = fetch }) {
  if (!apiKey) throw new Error('RESEND_API_KEY is required');
  if (!from) throw new Error('RESEND_FROM is required');

  return {
    name: 'resend',
    async send({ to, subject, text, html }) {
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject,
          text,
          html,
        }),
      });

      if (!res.ok) {
        const details = (await res.text()).slice(0, 500);
        throw new Error(`Resend responded ${res.status}: ${details}`);
      }

      const result = await res.json();
      return { accepted: true, id: result.id };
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
  if (env.MAILPIT_URL) {
    return createMailpitMailer({ baseUrl: env.MAILPIT_URL });
  }

  if (env.RESEND_API_KEY) {
    return createResendMailer({
      apiKey: env.RESEND_API_KEY,
      from: env.RESEND_FROM,
    });
  }

  if (env.NODE_ENV === 'production') {
    return {
      name: 'unconfigured',
      async send() {
        throw new Error('Production email provider is not configured');
      },
    };
  }

  return createLogMailer();
}
