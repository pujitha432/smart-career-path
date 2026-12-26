import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { auth } from '../middleware/auth.js';
import { createResetToken, GENERIC_RESET_MESSAGE, hashResetToken, isStrongPassword, normalizeEmail, RESET_TOKEN_TTL_MS } from '../services/password-reset.js';
import { createPasswordResetUrl, isEmailConfigured, sendPasswordResetEmail } from '../services/email.js';

const router = Router();
const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });
const fail = (res, message, status = 400) => res.status(status).json({ success: false, message });
function safeUser(user) { const value = user.toObject(); for (const key of ['passwordHash','passwordResetTokenHash','passwordResetExpires','tokenVersion','__v']) delete value[key]; return value; }
function issueToken(user) { return jwt.sign({ sub: user.id, ver: user.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: '7d' }); }

router.post('/register', async (req, res, next) => { try {
  const b = req.body || {}, name = typeof b.name === 'string' ? b.name.trim() : '', email = typeof b.email === 'string' ? b.email.trim() : '', password = b.password;
  if (name.length < 2 || name.length > 80) return fail(res, 'Name must be between 2 and 80 characters.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 'Enter a valid email address.');
  if (!isStrongPassword(password)) return fail(res, 'Use 10–72 characters with uppercase, lowercase, and a number.');
  const normalized = normalizeEmail(email);
  if (await User.exists({ email: normalized })) return fail(res, 'This email is already registered. Please log in.', 409);
  const user = await User.create({ name, email: normalized, passwordHash: await bcrypt.hash(password, 12), ...(b.education && typeof b.education === 'object' ? { education: b.education } : {}) });
  return ok(res, { token: issueToken(user), user: safeUser(user) }, 201);
} catch (e) { if (e.code === 11000) return fail(res, 'This email is already registered. Please log in.', 409); next(e); } });

router.post('/login', async (req, res, next) => { try {
  const email = typeof req.body?.email === 'string' ? normalizeEmail(req.body.email) : '', password = req.body?.password;
  if (!email || typeof password !== 'string') return fail(res, 'Enter your email and password.');
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !user.passwordHash || !await bcrypt.compare(password, user.passwordHash)) return fail(res, 'Email or password is incorrect.', 401);
  return ok(res, { token: issueToken(user), user: safeUser(user) });
} catch (e) { next(e); } });
router.get('/me', auth, (req, res) => ok(res, { user: safeUser(req.user) }));
router.post('/password/forgot', rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false, skipFailedRequests: true }), async (req, res, next) => { try {
  const email = req.body?.email;
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return fail(res, 'Enter a valid email address.');
  if (!isEmailConfigured()) return fail(res, 'Password reset email is unavailable. Configure the email settings in server/.env.', 503);
  const user = await User.findOne({ email: normalizeEmail(email) });
  if (user) { const { token, tokenHash } = createResetToken(); user.passwordResetTokenHash = tokenHash; user.passwordResetExpires = new Date(Date.now() + RESET_TOKEN_TTL_MS); await user.save(); try { await sendPasswordResetEmail(user.email, createPasswordResetUrl(token)); } catch { user.passwordResetTokenHash = undefined; user.passwordResetExpires = undefined; await user.save(); console.error('Password reset email delivery failed.'); } }
  return ok(res, { message: GENERIC_RESET_MESSAGE });
} catch (e) { next(e); } });
router.post('/password/reset', async (req, res, next) => { try {
  const { token, password, confirmPassword } = req.body || {};
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) return fail(res, 'This password reset link is invalid or has expired.');
  if (!isStrongPassword(password)) return fail(res, 'Use 10–72 characters with uppercase, lowercase, and a number.');
  if (password !== confirmPassword) return fail(res, 'Your passwords do not match.');
  const user = await User.findOneAndUpdate({ passwordResetTokenHash: hashResetToken(token), passwordResetExpires: { $gt: new Date() } }, { $set: { passwordHash: await bcrypt.hash(password, 12) }, $unset: { passwordResetTokenHash: 1, passwordResetExpires: 1 }, $inc: { tokenVersion: 1 } }, { new: true });
  if (!user) return fail(res, 'This password reset link is invalid or has expired.');
  return ok(res, { message: 'Your password has been reset. Please log in with your new password.' });
} catch (e) { next(e); } });

export default router;
