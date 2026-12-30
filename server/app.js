import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasMongoUri } from './load-env.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { isEmailConfigured } from './services/email.js';
import { isCareerAssistantConfigured } from './services/career-assistant.js';
import journeyRoutes from './routes/journey.js';
import chatbotRoutes from './routes/chatbot.js';
import googleAuthRoutes from './routes/google-auth.js';
import authRoutes from './routes/auth.js';
import { assessmentDomains, assessmentQuestionBankCount } from './data/assessment.js';

const app = express();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(__dirname, '../client/dist');

const configuredOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    const localDev = process.env.NODE_ENV !== 'production'
      && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin || '');
    callback(null, !origin || origin === configuredOrigin || localDev);
  },
}));

app.use(express.json({ limit: '100kb' }));

const ok = (res, data) => res.status(200).json({ success: true, data });
const fail = (res, message, status = 404) =>
  res.status(status).json({ success: false, message });

app.use('/api/auth', authRoutes);
app.use('/api/auth', googleAuthRoutes);

app.use('/api', (req, res, next) => {
  if (req.path === '/health' || mongoose.connection.readyState === 1) {
    return next();
  }
  return fail(
    res,
    'MongoDB database unavailable. Check database configuration and connection.',
    503
  );
});

app.get('/api/health', (_req, res) => {
  const connected = mongoose.connection.readyState === 1;

  return ok(res, {
    status: connected ? 'ok' : 'degraded',
    database: connected ? 'connected' : 'disconnected',
    databaseConfigured: hasMongoUri(),
    emailResetConfigured: isEmailConfigured(),
    aiAssistantConfigured: isCareerAssistantConfigured(),
    questionBank: {
      type: 'curated-domain-assessment',
      count: assessmentQuestionBankCount,
      questionsPerAttempt: 10,
      domains: assessmentDomains.length,
    },
  });
});

app.use('/api', googleAuthRoutes);
app.use('/api', journeyRoutes);
app.use('/api', chatbotRoutes);

// Serve React frontend files
app.use(express.static(clientDist));

// Handle React frontend routes
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) {
    return next();
  }

  res.sendFile(path.join(clientDist, 'index.html'), (err) => {
    if (err) next(err);
  });
});

// Handle unknown API routes
app.use('/api', (req, res) =>
  fail(res, 'The requested API route was not found.', 404)
);

// Error handler
app.use((error, _req, res, _next) => {
  console.error(error);

  const status =
    error.status ||
    error.statusCode ||
    (error.name === 'ValidationError' ? 400 : 500);

  const message = status >= 500
    ? (process.env.NODE_ENV === 'production'
        ? 'Something went wrong.'
        : 'Request could not be completed.')
    : error.type === 'entity.parse.failed'
      ? 'Request body must contain valid JSON.'
      : error.message;

  return fail(res, message, status);
});

export default app;
