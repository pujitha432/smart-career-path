import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { buildStudentContext, getCareerAssistantResponse, isCareerAssistantConfigured } from '../services/career-assistant.js';
import chatbotRoutes from '../routes/chatbot.js';

test('assistant reports missing API configuration without making a request', async () => {
  let requested = false;
  await assert.rejects(
    getCareerAssistantResponse({ message: 'What next?', provider: 'openai', apiKey: '', fetchImpl: async () => { requested = true; } }),
    (error) => error.status === 503 && error.message.includes('AI_API_KEY'),
  );
  await assert.rejects(
    getCareerAssistantResponse({ message: 'What next?', provider: 'openai', apiKey: 'your_actual_openai_api_key', fetchImpl: async () => { requested = true; } }),
    (error) => error.status === 503 && /looks like a placeholder/.test(error.message),
  );
  assert.equal(requested, false);
});

test('assistant sends app guidance and only the permitted saved student context', async () => {
  const user = {
    email: 'private@example.test',
    skills: ['JavaScript'],
    interests: ['web apps'],
    education: { level: 'Undergraduate', field: 'Computer Science' },
    assessment: { status: 'completed', score: 8, percentage: 80, careerId: 'software-developer', strengths: ['Logic'], skillGaps: ['Testing'], answers: { secret: 2 } },
    roadmap: { status: 'in-progress', phases: [{ title: 'Foundations', tasks: [{ title: 'Practice JavaScript', completed: false }] }] },
    dailyGoalMinutes: 30,
    earnedBadges: [{ title: 'Assessment complete' }],
  };
  let request;
  const reply = await getCareerAssistantResponse({
    message: 'What should I learn next?',
    history: [{ role: 'user', content: 'I completed an assessment.' }],
    user,
    apiKey: 'test-only-key',
    fetchImpl: async (url, options) => {
      request = { url, ...options, body: JSON.parse(options.body) };
      return { ok: true, json: async () => ({ output: [{ content: [{ type: 'output_text', text: 'Start with your saved JavaScript practice task.' }] }] }) };
    },
  });

  assert.equal(reply, 'Start with your saved JavaScript practice task.');
  assert.equal(request.url, 'https://api.openai.com/v1/responses');
  assert.equal(request.headers.Authorization, 'Bearer test-only-key');
  assert.equal(request.body.store, false);
  assert.match(request.body.instructions, /exactly 10 domain-specific questions/);
  assert.match(request.body.instructions, /"scoreOutOfTen":8/);
  assert.match(request.body.instructions, /Practice JavaScript/);
  assert.doesNotMatch(request.body.instructions, /private@example\.test|"secret":2/);
  assert.equal(request.body.input.at(-1).content, 'What should I learn next?');
});

test('anonymous assistant context does not invent assessment or profile data', () => {
  const context = buildStudentContext(null);
  assert.match(context, /unavailable because this visitor is not signed in/);
  assert.doesNotMatch(context, /score|careerRecommendation/);
});

test('provider errors are sanitized and do not reveal provider response bodies', async () => {
  await assert.rejects(
    getCareerAssistantResponse({
      message: 'Help me choose a career.',
      provider: 'openai',
      apiKey: 'test-only-key',
      fetchImpl: async () => ({ ok: false, status: 401, text: async () => 'secret provider detail' }),
    }),
    (error) => error.status === 502 && !error.message.includes('secret provider detail') && !error.message.includes('test-only-key'),
  );
});

test('Ollama provider uses its local chat API without an API key', async () => {
  const oldBase = process.env.OLLAMA_BASE_URL;
  const oldModel = process.env.OLLAMA_MODEL;
  process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:11434/';
  process.env.OLLAMA_MODEL = 'test-model';
  try {
    let request;
    const reply = await getCareerAssistantResponse({
      message: 'What should I learn next?', provider: 'ollama', apiKey: '',
      fetchImpl: async (url, options) => {
        request = { url, ...options, body: JSON.parse(options.body) };
        return { ok: true, json: async () => ({ message: { content: 'Learn JavaScript basics next.' } }) };
      },
    });
    assert.equal(reply, 'Learn JavaScript basics next.');
    assert.equal(request.url, 'http://127.0.0.1:11434/api/chat');
    assert.equal(request.body.model, 'test-model');
    assert.equal(request.body.stream, false);
    assert.equal(request.body.messages.at(-1).content, 'What should I learn next?');
    assert.equal(request.headers.Authorization, undefined);
  } finally {
    if (oldBase === undefined) delete process.env.OLLAMA_BASE_URL; else process.env.OLLAMA_BASE_URL = oldBase;
    if (oldModel === undefined) delete process.env.OLLAMA_MODEL; else process.env.OLLAMA_MODEL = oldModel;
  }
});

test('selected Ollama reports configured without treating a placeholder key as valid OpenAI credentials', () => {
  const oldProvider = process.env.AI_PROVIDER;
  const oldKey = process.env.AI_API_KEY;
  process.env.AI_PROVIDER = 'ollama';
  process.env.AI_API_KEY = 'replace_with_your_openai_api_key';
  try {
    assert.equal(isCareerAssistantConfigured(), true);
    assert.equal(isCareerAssistantConfigured('openai', 'replace_with_your_openai_api_key'), false);
  } finally {
    if (oldProvider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = oldProvider;
    if (oldKey === undefined) delete process.env.AI_API_KEY; else process.env.AI_API_KEY = oldKey;
  }
});

test('Ollama connection failures return a clear local setup message', async () => {
  await assert.rejects(
    getCareerAssistantResponse({ message: 'Help me plan.', provider: 'ollama', apiKey: '', fetchImpl: async () => { throw new Error('connection refused'); } }),
    (error) => error.status === 502 && /Start Ollama and download the configured model/.test(error.message),
  );
});

test('Groq uses its server-side key and chat completions API when selected', async () => {
  const oldGroqModel = process.env.GROQ_MODEL;
  const oldAiModel = process.env.AI_MODEL;
  delete process.env.GROQ_MODEL;
  process.env.AI_MODEL = 'gpt-4.1-mini';
  try {
    let request;
    const reply = await getCareerAssistantResponse({
      message: 'How do I start learning web development?',
      history: [{ role: 'assistant', content: 'What interests you?' }],
      provider: 'groq',
      groqApiKey: 'test-groq-secret-key',
      fetchImpl: async (url, options) => {
        request = { url, ...options, body: JSON.parse(options.body) };
        return { ok: true, json: async () => ({ choices: [{ message: { content: 'Start with HTML and build a small page.' } }] }) };
      },
    });
    assert.equal(reply, 'Start with HTML and build a small page.');
    assert.equal(request.url, 'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(request.headers.Authorization, 'Bearer test-groq-secret-key');
    assert.equal(request.body.model, 'openai/gpt-oss-20b');
    assert.equal(request.body.max_completion_tokens, 700);
    assert.equal(request.body.messages[0].role, 'system');
    assert.equal(request.body.messages.at(-1).content, 'How do I start learning web development?');
  } finally {
    if (oldGroqModel === undefined) delete process.env.GROQ_MODEL; else process.env.GROQ_MODEL = oldGroqModel;
    if (oldAiModel === undefined) delete process.env.AI_MODEL; else process.env.AI_MODEL = oldAiModel;
  }
});

test('Groq requires a real server key and explains free-tier limits clearly', async () => {
  let requested = false;
  await assert.rejects(
    getCareerAssistantResponse({ message: 'Help me plan.', provider: 'groq', groqApiKey: 'replace_with_your_groq_api_key', fetchImpl: async () => { requested = true; } }),
    (error) => error.status === 503 && /GROQ_API_KEY/.test(error.message),
  );
  assert.equal(requested, false);

  await assert.rejects(
    getCareerAssistantResponse({
      message: 'Help me plan.', provider: 'groq', groqApiKey: 'test-groq-secret-key',
      fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({ error: { code: 'rate_limit_exceeded', message: 'provider private details' } }) }),
    }),
    (error) => error.status === 429 && /Groq's rate or free usage limit has been reached/.test(error.message) && !error.message.includes('provider private details'),
  );
});

test('Groq maps authentication, permission, missing-model, and server errors to clear messages', async () => {
  const cases = [
    { status: 401, apiStatus: 503, message: /Groq rejected the API key/ },
    { status: 403, apiStatus: 403, message: /Groq denied access to this model/ },
    { status: 404, apiStatus: 404, message: /could not find the configured model or endpoint/ },
    { status: 500, apiStatus: 502, message: /temporary server problem/ },
  ];
  for (const item of cases) {
    await assert.rejects(
      getCareerAssistantResponse({
        message: 'Help me plan.', provider: 'groq', groqApiKey: 'test-groq-secret-key',
        fetchImpl: async () => ({ ok: false, status: item.status, json: async () => ({ error: { message: 'private provider response' } }) }),
      }),
      (error) => error.status === item.apiStatus && item.message.test(error.message) && !error.message.includes('private provider response') && !error.message.includes('test-groq-secret-key'),
    );
  }
  await assert.rejects(
    getCareerAssistantResponse({ message: 'Help me plan.', provider: 'groq', groqApiKey: 'test-groq-secret-key', fetchImpl: async () => { throw new Error('socket failure'); } }),
    (error) => error.status === 502 && /Groq could not be reached/.test(error.message),
  );
});

test('Groq is reported configured only when a non-placeholder key is present', () => {
  const oldProvider = process.env.AI_PROVIDER;
  const oldGroqKey = process.env.GROQ_API_KEY;
  process.env.AI_PROVIDER = 'groq';
  process.env.GROQ_API_KEY = 'test-groq-secret-key';
  try {
    assert.equal(isCareerAssistantConfigured(), true);
    assert.equal(isCareerAssistantConfigured('groq', 'replace_with_your_groq_api_key'), false);
  } finally {
    if (oldProvider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = oldProvider;
    if (oldGroqKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = oldGroqKey;
  }
});

test('chatbot route returns the Groq free-tier limit message without exposing provider details', async () => {
  const oldProvider = process.env.AI_PROVIDER;
  const oldKey = process.env.GROQ_API_KEY;
  const oldFetch = globalThis.fetch;
  process.env.AI_PROVIDER = 'groq';
  process.env.GROQ_API_KEY = 'test-groq-secret-key';
  globalThis.fetch = async (url, options) => String(url).includes('api.groq.com')
    ? { ok: false, status: 429, json: async () => ({ error: { code: 'rate_limit_exceeded', message: 'private provider details' } }) }
    : oldFetch(url, options);
  const app = express();
  app.use(express.json());
  app.use('/api', chatbotRoutes);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, () => resolve(listener));
  });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/chatbot`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'What should I learn next?' }),
    });
    const result = await response.json();
    assert.equal(response.status, 429);
    assert.match(result.message, /Groq's rate or free usage limit has been reached/);
    assert.doesNotMatch(result.message, /private provider details|test-groq-secret-key/);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = oldFetch;
    if (oldProvider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = oldProvider;
    if (oldKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = oldKey;
  }
});

test('chat endpoint validates input and clearly reports missing or placeholder AI configuration', async () => {
  const oldKey = process.env.AI_API_KEY;
  const oldProvider = process.env.AI_PROVIDER;
  process.env.AI_PROVIDER = 'openai';
  process.env.AI_API_KEY = 'your_actual_openai_api_key';
  const app = express();
  app.use(express.json());
  app.use('/api', chatbotRoutes);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/chatbot`;
  try {
    const invalid = await fetch(baseUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: '   ' }) });
    assert.equal(invalid.status, 400);
    const notConfigured = await fetch(baseUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'What features are available?' }) });
    assert.equal(notConfigured.status, 503);
    assert.match((await notConfigured.json()).message, /AI_API_KEY/);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    if (oldKey !== undefined) process.env.AI_API_KEY = oldKey;
    if (oldProvider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = oldProvider;
  }
});
