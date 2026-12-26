import { Resend } from 'resend';

let resendClientFactory = apiKey => new Resend(apiKey);
export function setResendClientFactory(factory) {
  const previous = resendClientFactory;
  resendClientFactory = factory;
  return previous;
}

function usable(value) {
  return Boolean(value?.trim() && !/replace|your[-_](?:provider|verified[-_]domain)|your-(?:provider|verified-domain)\.example/i.test(value));
}

export function isEmailConfigured() {
  const { RESEND_API_KEY, RESEND_FROM, FRONTEND_BASE_URL } = process.env;
  if (![RESEND_API_KEY, RESEND_FROM, FRONTEND_BASE_URL].every(usable)) return false;
  try { return ['http:', 'https:'].includes(new URL(FRONTEND_BASE_URL).protocol); }
  catch { return false; }
}

export function createPasswordResetUrl(token) {
  const url = new URL('/reset-password', process.env.FRONTEND_BASE_URL);
  url.searchParams.set('token', token);
  return url.toString();
}

export async function sendPasswordResetEmail(to, resetUrl) {
  if (!isEmailConfigured()) throw new Error('Resend email is not configured.');
  const resend = resendClientFactory(process.env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: process.env.RESEND_FROM,
    to: [to],
    subject: 'Reset your Smart Career Path password',
    text: `Use this link to reset your password. It expires in 20 minutes and can only be used once:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
  });
  if (error) throw new Error('Resend could not accept the password reset email.');
}
