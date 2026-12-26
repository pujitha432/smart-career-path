import { createPublicKey, randomBytes, verify as verifySignature } from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';

const router = Router();
const requiredGoogleSettings = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'];
const fail = (res, message, status = 400) => res.status(status).json({ success: false, message });
let signingKeys;
let signingKeysExpireAt = 0;

function getGoogleSettings() {
  const settings = Object.fromEntries(requiredGoogleSettings.map((key) => [key, process.env[key]?.trim()]));
  if (requiredGoogleSettings.some((key) => !settings[key] || /placeholder|replace_with|<|>/i.test(settings[key]))) return null;
  const backendBase = (process.env.BACKEND_BASE_URL?.trim() || `http://localhost:${process.env.PORT || 5000}`).replace(/\/+$/, '');
  settings.GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI?.trim() || `${backendBase}/api/auth/google/callback`;
  try {
    const redirect = new URL(settings.GOOGLE_REDIRECT_URI);
    if (!['http:', 'https:'].includes(redirect.protocol)) return null;
  } catch {
    return null;
  }
  return settings;
}

function allowedClientOrigin(origin) {
  if (typeof origin !== 'string') return null;
  const configured = process.env.CLIENT_ORIGIN?.trim() || 'http://localhost:5173';
  if (origin === configured) return origin;
  if (process.env.NODE_ENV !== 'production'
    && ['http://localhost:5173', 'http://127.0.0.1:5173'].includes(origin)) return origin;
  return null;
}

function clientRedirect(origin, error) {
  const target = new URL('/login', origin);
  if (error) target.searchParams.set('google_error', error);
  return target.toString();
}

function safeUser(user) {
  const result = user.toObject();
  for (const key of ['passwordHash', 'passwordResetTokenHash', 'passwordResetExpires', 'tokenVersion', '__v']) delete result[key];
  return result;
}

async function getGoogleSigningKeys() {
  if (signingKeys && Date.now() < signingKeysExpireAt) return signingKeys;
  const response = await fetch('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('Google signing keys are unavailable.');
  const payload = await response.json();
  const maxAge = Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/i)?.[1] || 300);
  signingKeys = new Map((payload.keys || []).map((key) => [key.kid, key]));
  signingKeysExpireAt = Date.now() + Math.min(maxAge, 3600) * 1000;
  return signingKeys;
}

async function verifyGoogleIdToken(idToken, settings, nonce) {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('Google returned an invalid sign-in token.');
  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new Error('Google returned an invalid sign-in token.');
  const keys = await getGoogleSigningKeys();
  const jwk = keys.get(header.kid);
  if (!jwk) {
    signingKeysExpireAt = 0;
    const refreshedKeys = await getGoogleSigningKeys();
    const refreshedKey = refreshedKeys.get(header.kid);
    if (!refreshedKey) throw new Error('Google returned an invalid sign-in token.');
    if (!verifySignature('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: refreshedKey, format: 'jwk' }), Buffer.from(parts[2], 'base64url'))) throw new Error('Google returned an invalid sign-in token.');
  } else if (!verifySignature('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url'))) {
    throw new Error('Google returned an invalid sign-in token.');
  }
  const now = Math.floor(Date.now() / 1000);
  const issuers = ['https://accounts.google.com', 'accounts.google.com'];
  const audience = Array.isArray(claims.aud) ? claims.aud.includes(settings.GOOGLE_CLIENT_ID) : claims.aud === settings.GOOGLE_CLIENT_ID;
  if (!issuers.includes(claims.iss) || !audience || !Number.isFinite(claims.exp) || claims.exp <= now || claims.nonce !== nonce || claims.email_verified !== true || typeof claims.email !== 'string') {
    throw new Error('Google could not verify this account. Please try again.');
  }
  return claims;
}

router.get('/google/url', (req, res) => {
  const settings = getGoogleSettings();
  if (!settings) return fail(res, 'Google sign-in is not configured. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to server/.env.', 503);
  const origin = allowedClientOrigin(String(req.query.origin || ''));
  if (!origin) return fail(res, 'This website address is not allowed to start Google sign-in.', 400);
  const nonce = randomBytes(24).toString('base64url');
  const state = jwt.sign({ purpose: 'google-oauth-state', nonce, origin }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.search = new URLSearchParams({
    client_id: settings.GOOGLE_CLIENT_ID,
    redirect_uri: settings.GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    prompt: 'select_account',
  }).toString();
  return res.json({ success: true, data: { url: authUrl.toString() } });
});

router.get('/google/callback', async (req, res) => {
  let origin = allowedClientOrigin(String(req.query.origin || '')) || allowedClientOrigin(process.env.CLIENT_ORIGIN || 'http://localhost:5173');
  if (req.query.error) {
    try {
      const state = jwt.verify(String(req.query.state || ''), process.env.JWT_SECRET);
      if (state.purpose === 'google-oauth-state' && allowedClientOrigin(state.origin)) origin = state.origin;
    } catch { /* Return to the configured login page if Google did not return valid state. */ }
    return res.redirect(clientRedirect(origin, req.query.error === 'access_denied' ? 'cancelled' : 'failed'));
  }
  const settings = getGoogleSettings();
  if (!settings) return res.redirect(clientRedirect(origin, 'not_configured'));
  let state;
  try {
    state = jwt.verify(String(req.query.state || ''), process.env.JWT_SECRET);
    if (state.purpose !== 'google-oauth-state' || !state.nonce || !allowedClientOrigin(state.origin)) throw new Error('Invalid OAuth state');
    origin = state.origin;
  } catch {
    return res.redirect(clientRedirect(origin, 'failed'));
  }
  if (typeof req.query.code !== 'string' || req.query.code.length > 4096) return res.redirect(clientRedirect(origin, 'failed'));
  if (mongoose.connection.readyState !== 1) return res.redirect(clientRedirect(origin, 'database_unavailable'));

  let failureStage = 'google-token-exchange';
  try {
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: req.query.code, client_id: settings.GOOGLE_CLIENT_ID, client_secret: settings.GOOGLE_CLIENT_SECRET, redirect_uri: settings.GOOGLE_REDIRECT_URI, grant_type: 'authorization_code' }),
      signal: AbortSignal.timeout(15000),
    });
    if (!tokenResponse.ok) throw new Error('Google token exchange failed.');
    const tokens = await tokenResponse.json();
    if (typeof tokens.id_token !== 'string') throw new Error('Google did not return an account token.');
    failureStage = 'google-token-verification';
    const claims = await verifyGoogleIdToken(tokens.id_token, settings, state.nonce);
    failureStage = 'account-lookup-or-creation';
    const email = claims.email.trim().toLowerCase();
    let user = await User.findOne({ email });
    if (!user) {
      const name = String(claims.name || email.split('@')[0]).trim().slice(0, 80) || 'Student';
      const randomPassword = randomBytes(48).toString('base64url');
      try {
        user = await User.create({ name, email, passwordHash: await bcrypt.hash(randomPassword, 12) });
      } catch (error) {
        if (error.code !== 11000) throw error;
        user = await User.findOne({ email });
      }
    }
    if (!user) throw new Error('Could not create your Smart Career Path account.');
    const token = jwt.sign({ sub: user.id, ver: user.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: '7d' });
    const callback = new URL('/auth/google/callback', origin);
    callback.hash = new URLSearchParams({ token }).toString();
    return res.redirect(callback.toString());
  } catch (error) {
    // Log only a fixed stage label; OAuth codes, tokens, account data, and provider error bodies are sensitive.
    console.error(`Google sign-in failed during ${failureStage}.`);
    return res.redirect(clientRedirect(origin, 'failed'));
  }
});

export default router;
