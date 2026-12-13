import crypto from 'node:crypto';

const CAPTCHA_TTL_MS = 10 * 60 * 1000;
const usedNonces = new Map();

function captchaSecret() {
  const secret = process.env.CAPTCHA_SECRET || process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('CAPTCHA_SECRET or JWT_SECRET must be set');
  }
  return secret;
}

function sweepExpiredNonces(now = Date.now()) {
  if (usedNonces.size < 200) return;
  for (const [nonce, expiresAt] of usedNonces.entries()) {
    if (expiresAt <= now) usedNonces.delete(nonce);
  }
}

function signAnswer(nonce, answer, expiresAt) {
  return crypto
    .createHmac('sha256', captchaSecret())
    .update(`${nonce}:${answer}:${expiresAt}`)
    .digest('base64url');
}

function buildCaptchaSvg(expression) {
  const escaped = expression.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="52" viewBox="0 0 180 52" role="img" aria-label="Security math challenge">',
    '<rect width="180" height="52" rx="12" fill="#fdf2f8" stroke="#f9a8d4" stroke-width="1.5"/>',
    '<path d="M10 14 Q 60 38, 170 16" stroke="#f472b6" stroke-opacity="0.35" fill="none" stroke-width="1.5"/>',
    '<path d="M12 40 Q 95 10, 168 38" stroke="#c084fc" stroke-opacity="0.35" fill="none" stroke-width="1.5"/>',
    `<text x="90" y="33" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="20" font-weight="700" fill="#831843" letter-spacing="1.5">${escaped}</text>`,
    '</svg>',
  ].join('');
}

/**
 * Issue a signed, single-use SVG arithmetic CAPTCHA challenge.
 */
export function createCaptchaChallenge() {
  const a = crypto.randomInt(2, 16);
  const b = crypto.randomInt(1, 10);
  const useAdd = crypto.randomInt(0, 2) === 0 || a < b;
  const answer = useAdd ? String(a + b) : String(a - b);
  const expression = useAdd ? `${a} + ${b} = ?` : `${a} - ${b} = ?`;

  const nonce = crypto.randomBytes(16).toString('base64url');
  const expiresAt = Date.now() + CAPTCHA_TTL_MS;
  const sig = signAnswer(nonce, answer, expiresAt);
  const captchaToken = `${nonce}.${expiresAt}.${sig}`;
  const svg = buildCaptchaSvg(expression);

  return {
    captchaToken,
    svg,
    expiresInSeconds: Math.floor(CAPTCHA_TTL_MS / 1000),
  };
}

/**
 * Verify a signed CAPTCHA challenge (or Cloudflare Turnstile token when configured).
 */
export async function verifyCaptchaChallenge({ captchaToken, captchaAnswer, remoteIp } = {}) {
  if (process.env.TURNSTILE_SECRET_KEY) {
    if (!captchaToken) {
      throw Object.assign(new Error('Please complete the security captcha'), {
        status: 400,
        code: 'CAPTCHA_FAILED',
      });
    }
    const form = new URLSearchParams({
      secret: process.env.TURNSTILE_SECRET_KEY,
      response: String(captchaToken),
      ...(remoteIp ? { remoteip: remoteIp } : {}),
    });
    const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
    });
    const payload = await resp.json().catch(() => ({}));
    if (!payload.success) {
      throw Object.assign(new Error('Captcha verification failed. Please try again.'), {
        status: 400,
        code: 'CAPTCHA_FAILED',
      });
    }
    return true;
  }

  if (!captchaToken || captchaAnswer === undefined || captchaAnswer === null || String(captchaAnswer).trim() === '') {
    throw Object.assign(new Error('Please solve the security captcha challenge'), {
      status: 400,
      code: 'CAPTCHA_REQUIRED',
    });
  }

  const parts = String(captchaToken).split('.');
  if (parts.length !== 3) {
    throw Object.assign(new Error('Invalid captcha challenge token'), {
      status: 400,
      code: 'CAPTCHA_FAILED',
    });
  }

  const [nonce, expiresRaw, sig] = parts;
  const expiresAt = Number(expiresRaw);
  const now = Date.now();
  sweepExpiredNonces(now);

  if (!nonce || !Number.isFinite(expiresAt) || expiresAt < now) {
    throw Object.assign(new Error('Captcha challenge expired. Please refresh and try again.'), {
      status: 400,
      code: 'CAPTCHA_EXPIRED',
    });
  }

  if (usedNonces.has(nonce)) {
    throw Object.assign(new Error('Captcha challenge already used. Please refresh and try again.'), {
      status: 400,
      code: 'CAPTCHA_REPLAYED',
    });
  }

  const normalizedAnswer = String(captchaAnswer).trim();
  const expectedSig = signAnswer(nonce, normalizedAnswer, expiresAt);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);

  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw Object.assign(new Error('Incorrect captcha answer. Please try again.'), {
      status: 400,
      code: 'CAPTCHA_FAILED',
    });
  }

  usedNonces.set(nonce, expiresAt);
  return true;
}

export function clearUsedCaptchasForTest() {
  usedNonces.clear();
}
