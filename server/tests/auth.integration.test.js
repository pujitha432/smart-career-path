import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import app from '../app.js';
import User from '../models/User.js';
import {setResendClientFactory} from '../services/email.js';

test('signup normalization, duplicate rejection, reset token expiry/single use, session invalidation, and reset throttling', { skip: !process.env.TEST_MONGODB_URI }, async () => {
  const previous = { clientFactory: null, key: process.env.RESEND_API_KEY, from: process.env.RESEND_FROM, url: process.env.FRONTEND_BASE_URL };
  const email = `reset-test-${Date.now()}@example.test`;
  let server;
  const delivered = [];
  try {
    await mongoose.connect(process.env.TEST_MONGODB_URI);
    process.env.RESEND_API_KEY = 're_test_key';
    process.env.RESEND_FROM = 'Smart Career Path <test@example.test>';
    process.env.FRONTEND_BASE_URL = 'http://localhost:5173';
    previous.clientFactory = setResendClientFactory(() => ({ emails: { send: async message => { delivered.push(message); return { data: { id: 'test-email-id' }, error: null }; } } }));
    server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const call = (path, body, options = {}) => fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...options.headers }, body: JSON.stringify(body) });

    const signup = await call('/auth/register', { name: 'Reset Test', email: ` ${email.toUpperCase()} `, password: 'OriginalPass9' });
    assert.equal(signup.status, 201);
    const sessionToken = (await signup.json()).data.token;
    const user = await User.findOne({ email });
    assert.ok(user);
    const duplicate = await call('/auth/register', { name: 'Duplicate', email: email.toUpperCase(), password: 'OriginalPass9' });
    assert.equal(duplicate.status, 409);
    assert.match((await duplicate.json()).message, /This email is already registered/);
    assert.equal(await User.countDocuments({ email }), 1);

    const invalid = await call('/auth/password/reset', { token: 'a'.repeat(64), password: 'BrandNewPassword9', confirmPassword: 'BrandNewPassword9' });
    assert.equal(invalid.status, 400);
    assert.match((await invalid.json()).message, /invalid or has expired/i);

    setResendClientFactory(() => ({ emails: { send: async () => ({ data: null, error: { message: 'test provider failure' } }) } }));
    const deliveryFailure = await call('/auth/password/forgot', { email });
    assert.equal(deliveryFailure.status, 200);
    assert.match((await deliveryFailure.json()).data.message, /If an account exists/);
    const clearedAfterDeliveryFailure = await User.findById(user.id).select('+passwordResetTokenHash');
    assert.equal(clearedAfterDeliveryFailure.passwordResetTokenHash, undefined);
    setResendClientFactory(() => ({ emails: { send: async message => { delivered.push(message); return { data: { id: 'test-email-id' }, error: null }; } } }));

    await call('/auth/password/forgot', { email });
    let resetToken = new URL(delivered.at(-1).text.match(/http[^\s]+/)[0]).searchParams.get('token');
    const hashedOnly = await User.findById(user.id).select('+passwordResetTokenHash');
    assert.notEqual(hashedOnly.passwordResetTokenHash, resetToken);
    hashedOnly.passwordResetExpires = new Date(Date.now() - 1000);
    await hashedOnly.save();
    const expired = await call('/auth/password/reset', { token: resetToken, password: 'BrandNewPassword9', confirmPassword: 'BrandNewPassword9' });
    assert.equal(expired.status, 400);

    await call('/auth/password/forgot', { email });
    resetToken = new URL(delivered.at(-1).text.match(/http[^\s]+/)[0]).searchParams.get('token');
    const reset = await call('/auth/password/reset', { token: resetToken, password: 'BrandNewPassword9', confirmPassword: 'BrandNewPassword9' });
    assert.equal(reset.status, 200);
    const reused = await call('/auth/password/reset', { token: resetToken, password: 'AnotherNewPass8', confirmPassword: 'AnotherNewPass8' });
    assert.equal(reused.status, 400);
    const oldSession = await fetch(`${base}/auth/me`, { headers: { Authorization: `Bearer ${sessionToken}` } });
    assert.equal(oldSession.status, 401);
    const login = await call('/auth/login', { email, password: 'BrandNewPassword9' });
    assert.equal(login.status, 200);

    for (let i = 0; i < 2; i++) assert.equal((await call('/auth/password/forgot', { email: 'no-account@example.test' })).status, 200);
    assert.equal((await call('/auth/password/forgot', { email: 'no-account@example.test' })).status, 429);
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await User.deleteOne({ email });
    await mongoose.disconnect();
    setResendClientFactory(previous.clientFactory);
    for (const [key, value] of Object.entries({ RESEND_API_KEY: previous.key, RESEND_FROM: previous.from, FRONTEND_BASE_URL: previous.url })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
