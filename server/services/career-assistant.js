const APP_GUIDE = `Smart Career Path is a career-guidance web application. Its Smart Assessment presents exactly 10 domain-specific questions one at a time and stores a score, review, strengths, skill gaps, and career recommendation. Career Recommendations explain assessment-based fit. Personalized Roadmap provides phases and milestone tasks; Track & Achieve manages tasks and goals; Progress Tracking summarizes completed work. The student profile stores education, skills, and interests. The course catalog supports search and filters. The planner, motivation area, portfolio, resume builder, and interview practice are also available to signed-in students.`;

function boundedStrings(values, max = 8) {
  return Array.isArray(values) ? values.filter((value) => typeof value === 'string').slice(0, max).map((value) => value.slice(0, 100)) : [];
}

export function isValidAiApiKey(apiKey = process.env.AI_API_KEY) {
  const value = apiKey?.trim();
  return Boolean(value && !/(?:your_|replace[_ -]?with|placeholder|changeme|example|<|>)|^sk-[x]+$/i.test(value));
}

export function getCareerAssistantProvider() {
  const provider = (process.env.AI_PROVIDER || 'openai').trim().toLowerCase();
  if (provider === 'ollama') return provider;
  if (provider === 'groq') return isValidAiApiKey(process.env.GROQ_API_KEY) ? provider : null;
  return provider === 'openai' && isValidAiApiKey() ? provider : null;
}

export function isCareerAssistantConfigured(provider = process.env.AI_PROVIDER || 'openai', apiKey) {
  const selected = provider.trim().toLowerCase();
  if (selected === 'ollama') return true;
  if (selected === 'groq') return isValidAiApiKey(apiKey ?? process.env.GROQ_API_KEY);
  return selected === 'openai' && isValidAiApiKey(apiKey ?? process.env.AI_API_KEY);
}

export function buildStudentContext(user) {
  if (!user) return 'Student-specific context: unavailable because this visitor is not signed in. Do not infer or claim private student information.';
  const assessment = user.assessment || {};
  const phases = Array.isArray(user.roadmap?.phases) ? user.roadmap.phases : [];
  const tasks = phases.flatMap((phase) => (phase.tasks || []).map((task) => ({ phase: phase.title, title: task.title, completed: Boolean(task.completed) })));
  const safeContext = {
    profile: { educationLevel: user.education?.level || undefined, fieldOfStudy: user.education?.field || undefined, skills: boundedStrings(user.skills), interests: boundedStrings(user.interests) },
    assessment: assessment.status === 'completed' ? { status: assessment.status, domain: assessment.domain, scoreOutOfTen: Number.isFinite(assessment.score) ? assessment.score : undefined, percentage: Number.isFinite(assessment.percentage) ? assessment.percentage : undefined, careerRecommendation: assessment.recommendation?.title || assessment.recommendation?.careerId || assessment.careerId || undefined, strengths: boundedStrings(assessment.strengths), skillGaps: boundedStrings(assessment.skillGaps) } : { status: assessment.status || 'not-started' },
    roadmap: { status: user.roadmap?.status || 'not-started', currentPhase: phases.find((phase) => (phase.tasks || []).some((task) => !task.completed))?.title, completedTasks: tasks.filter((task) => task.completed).length, totalTasks: tasks.length, nextTasks: tasks.filter((task) => !task.completed).slice(0, 8) },
    trackAndAchieveTasks: (user.tasks || []).slice(0, 8).map(({ title, status, priority }) => ({ title, status, priority })),
    studyPlanner: (user.plannerTasks || []).filter((task) => task.status !== 'completed').slice(0, 6).map(({ title, status, priority, dueDate }) => ({ title, status, priority, dueDate })),
    dailyStudyGoalMinutes: Number.isFinite(user.dailyGoalMinutes) ? user.dailyGoalMinutes : undefined,
    recentLearning: { activeDaysInRecentLog: new Set((user.learningLog || []).slice(-60).map((entry) => entry.date).filter((date) => typeof date === 'string')).size, minutesInRecentLog: (user.learningLog || []).slice(-60).reduce((total, entry) => total + (Number.isFinite(entry.minutes) ? entry.minutes : 0), 0) },
    achievements: (user.earnedBadges || []).slice(0, 8).map((badge) => badge.title).filter(Boolean),
  };
  return `Authenticated student's saved application context (only these fields are provided):\n${JSON.stringify(safeContext)}`;
}

function makeInstructions(user) {
  return `You are Smart Career AI Assistant, a supportive career-guidance assistant inside Smart Career Path. Use the application guide and supplied student context to explain app features and suggest practical next steps. Personalize only from fields actually present. If information is missing, say so and explain how the student can add it. Never claim you changed or saved something in the app. Be clear, kind, concise, and avoid job guarantees.\n\nApplication guide:\n${APP_GUIDE}\n\n${buildStudentContext(user)}`;
}

function configurationError(provider) {
  const message = provider === 'groq'
    ? 'Groq is selected but GROQ_API_KEY is missing or looks like a placeholder. Add a valid key to server/.env, then restart the backend.'
    : provider === 'openai'
      ? 'OpenAI is selected but AI_API_KEY is missing or looks like a placeholder. Add a valid key to server/.env, then restart the backend.'
      : `Unsupported AI_PROVIDER "${provider}". Choose groq, ollama, or openai in server/.env.`;
  const error = new Error(message);
  error.status = 503;
  return error;
}

export async function getCareerAssistantResponse({ message, history = [], user = null, fetchImpl = fetch, apiKey = process.env.AI_API_KEY, groqApiKey = process.env.GROQ_API_KEY, model = process.env.AI_MODEL || 'gpt-4.1-mini', provider = process.env.AI_PROVIDER || 'openai' }) {
  provider = provider.trim().toLowerCase();
  if (provider === 'groq' && !isValidAiApiKey(groqApiKey)) throw configurationError(provider);
  if (provider !== 'ollama' && provider !== 'groq' && (provider !== 'openai' || !isValidAiApiKey(apiKey))) throw configurationError(provider);
  const instructions = makeInstructions(user);
  const safeHistory = history.slice(-8).map(({ role, content }) => ({ role, content }));
  const baseUrl = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const url = provider === 'ollama' ? `${baseUrl}/api/chat` : provider === 'groq' ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://api.openai.com/v1/responses';
  const headers = { 'Content-Type': 'application/json' };
  let body;
  if (provider === 'ollama') {
    body = { model: process.env.OLLAMA_MODEL || 'gemma4:e2b', messages: [{ role: 'system', content: instructions }, ...safeHistory, { role: 'user', content: message }], stream: false };
  } else if (provider === 'groq') {
    headers.Authorization = `Bearer ${groqApiKey}`;
    body = { model: process.env.GROQ_MODEL || 'openai/gpt-oss-20b', messages: [{ role: 'system', content: instructions }, ...safeHistory, { role: 'user', content: message }], max_completion_tokens: 700 };
  } else {
    headers.Authorization = `Bearer ${apiKey}`;
    body = { model, instructions, input: [...safeHistory, { role: 'user', content: message }], max_output_tokens: 700, store: false };
  }

  let response;
  try {
    response = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  } catch {
    const error = new Error(provider === 'ollama' ? 'The local AI service is not reachable. Start Ollama and download the configured model, then try again.' : provider === 'groq' ? 'Groq could not be reached right now. Check your internet connection and try again.' : 'The AI assistant could not be reached. Please try again shortly.');
    error.status = 502;
    throw error;
  }
  if (!response.ok) {
    let providerError = {};
    if (provider === 'groq') {
      try { providerError = (await response.json()).error || {}; } catch { /* Keep provider error details private. */ }
    }
    const rateLimited = response.status === 429 || response.status === 402 || providerError.code === 'rate_limit_exceeded' || providerError.code === 'quota_exceeded';
    let message;
    if (provider === 'groq') {
      if (rateLimited) message = "Groq's rate or free usage limit has been reached. Wait and try again, or check your Groq account limits.";
      else if (response.status === 401) message = 'Groq rejected the API key. Check GROQ_API_KEY in server/.env and restart the backend.';
      else if (response.status === 403) message = 'Groq denied access to this model. Check that your Groq account and API key can use the configured model.';
      else if (response.status === 404) message = 'Groq could not find the configured model or endpoint. Check GROQ_MODEL in server/.env and use a currently supported chat model.';
      else if (response.status >= 500) message = 'Groq is having a temporary server problem. Try again in a little while.';
      else message = 'Groq rejected the request. Check the GROQ_MODEL setting and try again.';
    } else if (rateLimited) message = 'The AI service rate limit has been reached. Wait a little and try again.';
    else if (provider === 'ollama') message = 'Ollama could not answer. Check that it is running and that the configured model is downloaded.';
    else message = 'The AI assistant is temporarily unavailable. Check the server AI configuration and try again.';
    const error = new Error(message);
    error.status = rateLimited ? 429
      : provider === 'groq' && response.status === 401 ? 503
        : provider === 'groq' && [403, 404].includes(response.status) ? response.status
          : 502;
    throw error;
  }
  try {
    const payload = await response.json();
    const text = provider === 'ollama'
      ? payload.message?.content?.trim()
      : provider === 'groq'
        ? payload.choices?.[0]?.message?.content?.trim()
        : (payload.output || []).flatMap((item) => item.content || []).filter((part) => part.type === 'output_text').map((part) => part.text).join('\n').trim();
    if (!text) throw new Error('No response text');
    return text.slice(0, 8000);
  } catch {
    const error = new Error('The AI assistant returned an unreadable response. Please try again.');
    error.status = 502;
    throw error;
  }
}
