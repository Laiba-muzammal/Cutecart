import express from 'express';
import { getAppPool } from '../../db/pool.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { optionalAuth, requireAuth } from './auth.middleware.js';
import { sendAuthEmail } from '../notifications/notifications.service.js';
import {
  emailSchema,
  idParamSchema,
  loginSchema,
  mfaCodeSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from './auth.schema.js';
import {
  audit,
  changePassword,
  confirmMfaSetup,
  createEmailVerificationToken,
  createPasswordResetToken,
  deleteAccount,
  disableMfa,
  exportPersonalData,
  getUserByEmail,
  listSessions,
  loadUserSessionData,
  login,
  refreshSession,
  register,
  revokeAllSessions,
  revokeOwnedSession,
  revokeSession,
  safeUser,
  startMfaSetup,
  verifyEmail,
} from './auth.service.js';
import { createCaptchaChallenge, verifyCaptchaChallenge } from './captcha.service.js';
import { clearCsrfCookie, issueCsrfCookie } from './csrf.middleware.js';
import { mergeGuestCarts } from '../cart/cart.service.js';

export function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/',
  };
}

export function refreshCookieOptions() {
  return {
    ...cookieOptions(),
    maxAge: Number(process.env.REFRESH_TOKEN_DAYS || 7) * 24 * 60 * 60 * 1000,
  };
}

export function sendSession(res, session, status = 200) {
  res.cookie('access_token', session.accessToken, { ...cookieOptions(), maxAge: 15 * 60 * 1000 });
  res.cookie('refresh_token', session.refreshToken, refreshCookieOptions());
  issueCsrfCookie(res);
  return res.status(status).json({ data: { user: session.user } });
}

export function createAuthRouter({ pool, mailer } = {}) {
  const router = express.Router();
  const db = () => pool || getAppPool();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/captcha', (_req, res) => {
    return res.status(200).json({ data: createCaptchaChallenge() });
  });

  router.get('/csrf', (req, res) => {
    const csrfToken = issueCsrfCookie(res);
    return res.status(200).json({ data: { csrfToken } });
  });

  router.post('/register', validateBody(registerSchema), async (req, res, next) => {
    try {
      await verifyCaptchaChallenge({
        captchaToken: req.body.captchaToken,
        captchaAnswer: req.body.captchaAnswer,
        remoteIp: req.ip,
      });
      const session = await register(db(), req.body, req);
      await audit.record(db(), {
        actorId: session.user.id,
        action: 'auth.register',
        resourceType: 'user',
        resourceId: session.user.id,
        req,
      });
      return sendSession(res, session, 201);
    } catch (error) {
      return next(error);
    }
  });

  router.post('/login', validateBody(loginSchema), async (req, res, next) => {
    try {
      await verifyCaptchaChallenge({
        captchaToken: req.body.captchaToken,
        captchaAnswer: req.body.captchaAnswer,
        remoteIp: req.ip,
      });
      const session = await login(db(), req.body, req);
      await audit.record(db(), {
        actorId: session.user.id,
        tenantId: session.user.tenantId,
        storeId: session.user.storeId,
        role: session.user.role,
        action: 'auth.login',
        resourceType: 'user',
        resourceId: session.user.id,
        req,
      });
      const guestToken = req.cookies?.cc_guest_token;
      if (guestToken) {
        await mergeGuestCarts(db(), { userId: session.user.id, guestToken });
        res.clearCookie('cc_guest_token', cookieOptions());
      }
      return sendSession(res, session);
    } catch (error) {
      return next(error);
    }
  });

  router.post('/refresh', async (req, res, next) => {
    try {
      return sendSession(res, await refreshSession(db(), req.cookies?.refresh_token, req));
    } catch (error) {
      return next(error);
    }
  });

  router.post('/forgot-password', validateBody(emailSchema), async (req, res, next) => {
    try {
      const user = await getUserByEmail(db(), req.body.email);
      const resetToken = user ? createPasswordResetToken(user.id) : null;

      if (user && resetToken) {
        const frontendUrl = process.env.FRONTEND_URL || 'https://cutecart-sigma.vercel.app';

        await sendAuthEmail(db(), mailer, {
          userId: user.id,
          template: 'password_reset',
          payload: {
            actionUrl: `${frontendUrl.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(resetToken)}`,
          },
        });
      }

      if (user) {
        await audit.record(db(), {
          actorId: user.id,
          action: 'auth.password_reset_requested',
          resourceType: 'user',
          resourceId: user.id,
          req,
        });
      }

      const data = { message: 'If that account exists, a password-reset link has been sent.' };
      if (process.env.NODE_ENV !== 'production' && resetToken) {
        data.devResetToken = resetToken;
      }
      return res.json({ data });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/reset-password', validateBody(resetPasswordSchema), async (req, res, next) => {
    try {
      const userId = await changePassword(db(), req.body.token, req.body.password);
      await audit.record(db(), {
        actorId: userId,
        action: 'auth.password_reset_completed',
        resourceType: 'user',
        resourceId: userId,
        req,
      });
      return res.status(204).send();
    } catch (error) {
      return next(error);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      await revokeSession(db(), req.cookies?.refresh_token);
    } catch (error) {
      return next(error);
    }
    res.clearCookie('access_token', cookieOptions()).clearCookie('refresh_token', cookieOptions());
    clearCsrfCookie(res);
    return res.status(204).send();
  });

  router.get('/me', optionalAuth, requireAuth, async (req, res, next) => {
    try {
      const fresh = await loadUserSessionData(db(), req.user.id);
      if (!fresh) {
        return res.status(401).json({
          error: { code: 'UNAUTHENTICATED', message: 'Please sign in first' },
        });
      }
      issueCsrfCookie(res);
      return res.json({ data: { user: safeUser(fresh) } });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/email-verification', optionalAuth, requireAuth, async (req, res, next) => {
    try {
      const token = createEmailVerificationToken(req.user.id);
      const frontendUrl = process.env.FRONTEND_URL || 'https://cutecart-sigma.vercel.app';

      await sendAuthEmail(db(), mailer, {
        userId: req.user.id,
        template: 'email_verification',
        payload: {
          actionUrl: `${frontendUrl.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(token)}`,
        },
      });

      const data = { message: 'Verification email queued.' };
      if (process.env.NODE_ENV !== 'production') data.devVerificationToken = token;
      return res.json({ data });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/verify-email', validateBody(verifyEmailSchema), async (req, res, next) => {
    try {
      const userId = await verifyEmail(db(), req.body.token);
      await audit.record(db(), {
        actorId: userId,
        action: 'auth.email_verified',
        resourceType: 'user',
        resourceId: userId,
        req,
      });
      return res.status(204).send();
    } catch (error) {
      return next(error);
    }
  });

  router.get('/sessions', optionalAuth, requireAuth, async (req, res, next) => {
    try {
      return res.json({ data: { sessions: await listSessions(db(), req.user.id) } });
    } catch (error) {
      return next(error);
    }
  });

  router.delete(
    '/sessions/:id',
    optionalAuth,
    requireAuth,
    validateParams(idParamSchema),
    async (req, res, next) => {
      try {
        await revokeOwnedSession(db(), req.user.id, req.validatedParams.id);
        return res.status(204).send();
      } catch (error) {
        return next(error);
      }
    },
  );

  router.post('/mfa/setup', optionalAuth, requireAuth, async (req, res, next) => {
    if (req.user.role !== 'platform_admin') {
      return res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'MFA is required for platform administrators only' },
      });
    }
    try {
      return res.json({ data: await startMfaSetup(db(), req.user.id) });
    } catch (error) {
      return next(error);
    }
  });

  router.post(
    '/mfa/enable',
    optionalAuth,
    requireAuth,
    validateBody(mfaCodeSchema),
    async (req, res, next) => {
      if (req.user.role !== 'platform_admin') {
        return res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'MFA is required for platform administrators only' },
        });
      }
      try {
        await confirmMfaSetup(db(), req.user.id, req.body.code);
        await audit.record(db(), {
          actorId: req.user.id,
          role: req.user.role,
          action: 'auth.mfa_enabled',
          resourceType: 'user',
          resourceId: req.user.id,
          req,
        });
        return res.status(204).send();
      } catch (error) {
        return next(error);
      }
    },
  );

  router.post(
    '/mfa/disable',
    optionalAuth,
    requireAuth,
    validateBody(mfaCodeSchema),
    async (req, res, next) => {
      if (req.user.role !== 'platform_admin') {
        return res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'MFA is required for platform administrators only' },
        });
      }
      try {
        await disableMfa(db(), req.user.id, req.body.code);
        await audit.record(db(), {
          actorId: req.user.id,
          role: req.user.role,
          action: 'auth.mfa_disabled',
          resourceType: 'user',
          resourceId: req.user.id,
          req,
        });
        return res.status(204).send();
      } catch (error) {
        return next(error);
      }
    },
  );

  router.get('/privacy/export', optionalAuth, requireAuth, async (req, res, next) => {
    try {
      const exported = await exportPersonalData(db(), req.user);
      await audit.record(db(), {
        actorId: req.user.id,
        tenantId: req.user.tenantId,
        storeId: req.user.storeId,
        role: req.user.role,
        action: 'privacy.data_exported',
        resourceType: 'user',
        resourceId: req.user.id,
        req,
      });
      return res.json({ data: exported });
    } catch (error) {
      return next(error);
    }
  });

  router.delete('/privacy/account', optionalAuth, requireAuth, async (req, res, next) => {
    try {
      await audit.record(db(), {
        actorId: req.user.id,
        tenantId: req.user.tenantId,
        storeId: req.user.storeId,
        role: req.user.role,
        action: 'privacy.account_deleted',
        resourceType: 'user',
        resourceId: req.user.id,
        req,
      });
      await deleteAccount(db(), req.user.id);
      res
        .clearCookie('access_token', cookieOptions())
        .clearCookie('refresh_token', cookieOptions());
      clearCsrfCookie(res);
      return res.status(204).send();
    } catch (error) {
      return next(error);
    }
  });

  router.post('/logout-all', optionalAuth, requireAuth, async (req, res, next) => {
    try {
      await revokeAllSessions(db(), req.user.id);
      await audit.record(db(), {
        actorId: req.user.id,
        tenantId: req.user.tenantId,
        storeId: req.user.storeId,
        role: req.user.role,
        action: 'auth.logout_all',
        resourceType: 'user',
        resourceId: req.user.id,
        req,
      });
      res
        .clearCookie('access_token', cookieOptions())
        .clearCookie('refresh_token', cookieOptions());
      clearCsrfCookie(res);
      return res.status(204).send();
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
