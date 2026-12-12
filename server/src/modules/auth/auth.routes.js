import express from 'express';
import { getAppPool } from '../../db/pool.js';
import { optionalAuth, requireAuth } from './auth.middleware.js';
import { emailSchema, loginSchema, mfaCodeSchema, registerSchema, resetPasswordSchema } from './auth.schema.js';
import { changePassword, confirmMfaSetup, createEmailVerificationToken, createPasswordResetToken, deleteAccount, disableMfa, exportPersonalData, getUserByEmail, listSessions, login, recordAudit, refreshSession, register, revokeAllSessions, revokeOwnedSession, revokeSession, startMfaSetup, verifyEmail } from './auth.service.js';

function cookieOptions() {
  return { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' };
}

function refreshCookieOptions() {
  return { ...cookieOptions(), maxAge: Number(process.env.REFRESH_TOKEN_DAYS || 7) * 24 * 60 * 60 * 1000 };
}

function sendSession(res, session, status = 200) {
  res.cookie('access_token', session.accessToken, { ...cookieOptions(), maxAge: 15 * 60 * 1000 });
  res.cookie('refresh_token', session.refreshToken, refreshCookieOptions());
  return res.status(status).json({ data: { user: session.user } });
}

function validationError(res, parsed) {
  return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid request' } });
}

export function createAuthRouter({ pool } = {}) {
  const router = express.Router();
  const db = () => pool || getAppPool();

  router.post('/register', async (req, res, next) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return validationError(res, parsed);
    try {
      const session = await register(db(), parsed.data, req);
      await recordAudit(db(), { actorId: session.user.id, action: 'auth.register', resourceType: 'user', resourceId: session.user.id, req });
      return sendSession(res, session, 201);
    } catch (error) { return next(error); }
  });

  router.post('/login', async (req, res, next) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return validationError(res, parsed);
    try {
      const session = await login(db(), parsed.data, req);
      await recordAudit(db(), { actorId: session.user.id, tenantId: session.user.tenantId, storeId: session.user.storeId, action: 'auth.login', resourceType: 'user', resourceId: session.user.id, req });
      return sendSession(res, session);
    } catch (error) { return next(error); }
  });

  router.post('/refresh', async (req, res, next) => {
    try { return sendSession(res, await refreshSession(db(), req.cookies?.refresh_token, req)); }
    catch (error) { return next(error); }
  });

  router.post('/forgot-password', async (req, res, next) => {
    const parsed = emailSchema.safeParse(req.body);
    if (!parsed.success) return validationError(res, parsed);
    try {
      const user = await getUserByEmail(db(), parsed.data.email);
      // An email provider can consume this URL; only expose it during local development.
      const resetToken = user ? createPasswordResetToken(user.id) : null;
      if (user) await recordAudit(db(), { actorId: user.id, action: 'auth.password_reset_requested', resourceType: 'user', resourceId: user.id, req });
      const data = { message: 'If that account exists, a password-reset link has been sent.' };
      if (process.env.NODE_ENV !== 'production' && resetToken) data.devResetToken = resetToken;
      return res.json({ data });
    } catch (error) { return next(error); }
  });

  router.post('/reset-password', async (req, res, next) => {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) return validationError(res, parsed);
    try {
      const userId = await changePassword(db(), parsed.data.token, parsed.data.password);
      await recordAudit(db(), { actorId: userId, action: 'auth.password_reset_completed', resourceType: 'user', resourceId: userId, req });
      return res.status(204).send();
    } catch (error) { return next(error); }
  });

  router.post('/logout', async (req, res, next) => {
    try { await revokeSession(db(), req.cookies?.refresh_token); }
    catch (error) { return next(error); }
    res.clearCookie('access_token', cookieOptions()).clearCookie('refresh_token', cookieOptions());
    return res.status(204).send();
  });

  router.get('/me', optionalAuth, requireAuth, (req, res) => res.json({ data: { user: req.user } }));

  router.post('/email-verification', optionalAuth, requireAuth, async (req, res, next) => {
    try {
      const token = createEmailVerificationToken(req.user.id);
      const data = { message: 'Verification email queued.' };
      if (process.env.NODE_ENV !== 'production') data.devVerificationToken = token;
      return res.json({ data });
    } catch (error) { return next(error); }
  });

  router.post('/verify-email', async (req, res, next) => {
    if (!req.body?.token) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Verification token is required' } });
    try {
      const userId = await verifyEmail(db(), req.body.token);
      await recordAudit(db(), { actorId: userId, action: 'auth.email_verified', resourceType: 'user', resourceId: userId, req });
      return res.status(204).send();
    } catch (error) { return next(error); }
  });

  router.get('/sessions', optionalAuth, requireAuth, async (req, res, next) => {
    try { return res.json({ data: { sessions: await listSessions(db(), req.user.id) } }); }
    catch (error) { return next(error); }
  });

  router.delete('/sessions/:id', optionalAuth, requireAuth, async (req, res, next) => {
    try { await revokeOwnedSession(db(), req.user.id, req.params.id); return res.status(204).send(); }
    catch (error) { return next(error); }
  });

  router.post('/mfa/setup', optionalAuth, requireAuth, async (req, res, next) => {
    if (req.user.role !== 'platform_admin') return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'MFA is required for platform administrators only' } });
    try { return res.json({ data: await startMfaSetup(db(), req.user.id) }); }
    catch (error) { return next(error); }
  });

  router.post('/mfa/enable', optionalAuth, requireAuth, async (req, res, next) => {
    const parsed = mfaCodeSchema.safeParse(req.body);
    if (!parsed.success) return validationError(res, parsed);
    try { await confirmMfaSetup(db(), req.user.id, parsed.data.code); await recordAudit(db(), { actorId: req.user.id, action: 'auth.mfa_enabled', resourceType: 'user', resourceId: req.user.id, req }); return res.status(204).send(); }
    catch (error) { return next(error); }
  });

  router.post('/mfa/disable', optionalAuth, requireAuth, async (req, res, next) => {
    const parsed = mfaCodeSchema.safeParse(req.body);
    if (!parsed.success) return validationError(res, parsed);
    try { await disableMfa(db(), req.user.id, parsed.data.code); await recordAudit(db(), { actorId: req.user.id, action: 'auth.mfa_disabled', resourceType: 'user', resourceId: req.user.id, req }); return res.status(204).send(); }
    catch (error) { return next(error); }
  });

  router.get('/privacy/export', optionalAuth, requireAuth, async (req, res, next) => {
    try { return res.json({ data: await exportPersonalData(db(), req.user.id) }); }
    catch (error) { return next(error); }
  });

  router.delete('/privacy/account', optionalAuth, requireAuth, async (req, res, next) => {
    try { await deleteAccount(db(), req.user.id); await recordAudit(db(), { actorId: req.user.id, action: 'privacy.account_deleted', resourceType: 'user', resourceId: req.user.id, req }); res.clearCookie('access_token', cookieOptions()).clearCookie('refresh_token', cookieOptions()); return res.status(204).send(); }
    catch (error) { return next(error); }
  });

  router.post('/logout-all', optionalAuth, requireAuth, async (req, res, next) => {
    try {
      await revokeAllSessions(db(), req.user.id);
      res.clearCookie('access_token', cookieOptions()).clearCookie('refresh_token', cookieOptions());
      return res.status(204).send();
    } catch (error) { return next(error); }
  });

  return router;
}
