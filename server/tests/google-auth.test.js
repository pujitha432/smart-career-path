import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import googleAuthRoutes from '../routes/google-auth.js';

async function withGoogleAuthServer(run) {
  const app = express();
  app.use('/api/auth', googleAuthRoutes);
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}/api/auth/google`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test('Google sign-in explains when required OAuth credentials are missing', async () => {
  const previous = Object.fromEntries(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'].map((key) => [key, process.env[key]]));
  for (const key of Object.keys(previous)) delete process.env[key];
  try {
    await withGoogleAuthServer(async (url) => {
      const response = await fetch(`${url}/url?origin=http%3A%2F%2Flocalhost%3A5173`);
      assert.equal(response.status, 503);
      assert.match((await response.json()).message, /GOOGLE_CLIENT_ID.*GOOGLE_CLIENT_SECRET/);
    });
  } finally {
    for (const [key, value] of Object.entries(previous)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test('Google sign-in asks Google to choose an account and uses the configured callback', async () => {
  const keys = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI', 'CLIENT_ORIGIN', 'JWT_SECRET', 'PORT'];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'test-client-secret',
    CLIENT_ORIGIN: 'http://localhost:5173',
    JWT_SECRET: 'test-secret-that-is-long-enough-for-oauth-state',
    PORT: '5000',
  });
  try {
    await withGoogleAuthServer(async (url) => {
      const response = await fetch(`${url}/url?origin=http%3A%2F%2Flocalhost%3A5184`);
      assert.equal(response.status, 200);
      const authUrl = new URL((await response.json()).data.url);
      assert.equal(authUrl.origin, 'https://accounts.google.com');
      assert.equal(authUrl.searchParams.get('client_id'), process.env.GOOGLE_CLIENT_ID);
      assert.equal(authUrl.searchParams.get('redirect_uri'), 'http://localhost:5000/api/auth/google/callback');
      assert.equal(authUrl.searchParams.get('prompt'), 'select_account');
      assert.equal(authUrl.searchParams.get('response_type'), 'code');
      assert.match(authUrl.searchParams.get('scope'), /openid.*email.*profile/);
      assert.ok(authUrl.searchParams.get('state'));
      assert.ok(authUrl.searchParams.get('nonce'));
    });
  } finally {
    for (const [key, value] of Object.entries(previous)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test('Google cancellation returns the student to login with a clear cancellation state', async () => {
  const previous = process.env.CLIENT_ORIGIN;
  process.env.CLIENT_ORIGIN = 'http://localhost:5173';
  try {
    await withGoogleAuthServer(async (url) => {
      const response = await fetch(`${url}/callback?error=access_denied&origin=http%3A%2F%2Flocalhost%3A5173`, { redirect: 'manual' });
      assert.equal(response.status, 302);
      const location = new URL(response.headers.get('location'));
      assert.equal(location.pathname, '/login');
      assert.equal(location.searchParams.get('google_error'), 'cancelled');
    });
  } finally {
    if (previous === undefined) delete process.env.CLIENT_ORIGIN; else process.env.CLIENT_ORIGIN = previous;
  }
});
