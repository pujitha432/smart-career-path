import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { auth } from '../middleware/auth.js';
import { getCareerAssistantResponse } from '../services/career-assistant.js';

const router = Router();
const limitChat = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'You have sent several messages. Please wait a few minutes and try again.' },
});
const fail = (res, message, status) => res.status(status).json({ success: false, message });

// Public questions can use application guidance only. A supplied session is
// always verified before any student context can be read.
function optionalAuth(req, res, next) {
  if (!req.headers.authorization) return next();
  return auth(req, res, next);
}

router.post('/chatbot', limitChat, optionalAuth, async (req, res) => {
  const { message, history = [] } = req.body || {};
  if (typeof message !== 'string' || message.trim().length < 1 || message.trim().length > 1500) {
    return fail(res, 'Write a message between 1 and 1,500 characters.', 400);
  }
  if (!Array.isArray(history) || history.length > 20 || history.some((item) => !item || !['user', 'assistant'].includes(item.role) || typeof item.content !== 'string' || item.content.length > 2000)) {
    return fail(res, 'Chat history is invalid. Please start a new message.', 400);
  }

  try {
    const reply = await getCareerAssistantResponse({
      message: message.trim(),
      history: history.slice(-8).map(({ role, content }) => ({ role, content })),
      user: req.user || null,
    });
    return res.json({ success: true, data: { message: reply } });
  } catch (error) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 502;
    return fail(res, error.status ? error.message : 'The AI assistant is temporarily unavailable. Please try again.', status);
  }
});

export default router;
