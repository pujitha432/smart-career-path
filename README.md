# Smart Career Path

A full-stack career guidance app with React/Vite, Express, MongoDB/Mongoose, and JWT authentication.

## Run locally (Windows PowerShell)

Install Node.js 20+ and configure a MongoDB database. MongoDB does not need to be installed locally; MongoDB Atlas works with the included `mongodb+srv` URI placeholder. From the project folder, run:

```powershell
npm install
npm install --prefix server
npm install --prefix client
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
notepad server/.env
npm run seed
npm run dev
```

Set these values in the generated env files. Replace the Atlas URI placeholder with the URI from Atlas and replace `JWT_SECRET` with a random secret of at least 32 characters:

```env
# server/.env
PORT=5000
MONGODB_URI=mongodb+srv://<db_username>:<db_password>@<cluster_name>.xxxxx.mongodb.net/smart-career-path?retryWrites=true&w=majority
JWT_SECRET=replace-with-a-long-random-secret
CLIENT_ORIGIN=http://localhost:5173

# client/.env
VITE_API_URL=http://localhost:5000/api
```

In MongoDB Atlas, create a free cluster, add a database user with a password, and add your current IP address under Network Access. Choose **Connect â†’ Drivers â†’ Node.js** and copy the connection string. In `server/.env`, replace the username, password, and cluster host placeholders in `MONGODB_URI`; URL-encode special characters in the username or password. Keep the database name `smart-career-path` in the URI. The API listens on http://localhost:5000 and the app opens at http://localhost:5173.

### Password reset email

Password reset is delivered through the official Resend Node.js SDK. Create a Resend API key and verify a sender domain, then put these values in `server/.env` (the `.env.example` values are placeholders only):

```env
RESEND_API_KEY=re_your_resend_api_key
RESEND_FROM="Smart Career Path <no-reply@your-verified-domain.example>"
FRONTEND_BASE_URL=http://localhost:5173
```

Use a Resend API key and a sender address on a domain verified with Resend. Never place the key in frontend environment variables. `FRONTEND_BASE_URL` is the public frontend origin; reset links use its `/reset-password` route. The forgot endpoint reports a safe configuration error if the Resend settings are missing. Once configured, it returns the same generic response whether the email exists or not. `/api/health` reports only whether required settings are present; that does not prove Resend accepted an email. Reset links expire after 20 minutes, are single use, and password changes invalidate existing JWT sessions.

To verify the flow locally, start the app with `npm run dev`, register an account using an inbox you can access, then open **Forgot password?** on the login form and submit that same email. Open the message from your verified sender, follow its `/reset-password?token=...` link, choose a strong password, and sign in again. Submit the registration form again with the same address (including different casing or surrounding spaces) to verify the duplicate-account message and Log In link. Submitting a reset request for an unregistered address should show the same generic confirmation. If SMTP is not configured, the forgot page and API show that reset delivery is unavailable instead of claiming a message was sent.

The API starts in degraded mode if MongoDB is not configured or temporarily unavailable: `/api/health` reports `database: "disconnected"` and whether a URI is configured; database-backed endpoints return HTTP 503 while the server retries. Check `/api/health` after setting up Atlas. Run `npm run seed` only after it reports `database: "connected"`; user registration and other data features also require a live database.

Useful verification commands:

```powershell
npm test
npm run build
```

Backend tests that exercise MongoDB persistence, duplicate signup, email reset, token expiry/reuse, session invalidation, and reset rate limiting are opt-in. Set `TEST_MONGODB_URI` in the environment to a dedicated test database before running `npm test`; the integration test uses a mocked Resend client and does not send real email. Without that variable, these database integration cases are skipped.

The idempotent `npm run seed` command stores 1,120 original, structured career study units across 28 tracks and the domain assessment question bank. Each catalog record has a distinct title and topic, category, description, difficulty, estimated duration, skills, career roles, keywords, and learning outcomes. The units are original Smart Career Path learning material; no external provider, course link, or accreditation is claimed. The API returns the stored count and paginated search results rather than loading the entire catalog into the browser.

The authenticated course search supports names, categories, skills, learning topics, and related career roles. For example, `/api/courses?search=Python&page=1&limit=24&sort=title-asc` returns one page; filters include `domain` and `difficulty`. Other sort values are `title-desc`, `domain-asc`, `difficulty-asc`, `duration-asc`, and `newest`. The header search shows matching course links and Enter opens the full catalog results.

Each assessment attempt selects ten unique questions for one of the six available domains. Answers are saved one at a time and cannot be changed; the backend holds answer keys and calculates the score. Results include each correct answer, the student's choice, and explanations before the personalized recommendation, five-phase roadmap, tasks, and progress pages unlock in sequence.

## REST API

All successful responses use `{ "success": true, "data": ... }`; errors use `{ "success": false, "message": ... }`.

- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- `POST /api/auth/password/forgot`, `POST /api/auth/password/reset`
- `GET/PATCH /api/profile`, `GET /api/dashboard`
- `GET /api/assessment`, `POST /api/assessment/start`, `POST /api/assessment/answer`, `POST /api/assessment/submit`, `GET /api/assessment/result`
- `GET /api/careers`, `GET /api/roadmap`, `PATCH /api/roadmap/tasks/:taskId`, `GET /api/track`, `POST/PATCH /api/track/tasks`, `GET /api/progress`
- `GET /api/courses?search=&domain=&difficulty=&page=&limit=&sort=`, `GET /api/courses/:id`
- `POST /api/courses/:id/enroll`, `PATCH /api/courses/:id/progress`

Assessment answers, score, and recommendation are checked and computed on the server. Run `npm run seed` again to update the course catalog and question bank. Course pagination is capped at 48 records per response. Student journey state, results, roadmaps, and tasks are stored in MongoDB. Mongo transactions are not required.
