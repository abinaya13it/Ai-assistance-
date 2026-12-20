# MockInterview AI

Full-stack AI interview preparation platform built with **Next.js 16 (App Router, React 19, Tailwind v4, TypeScript)** and **Express 5, Mongoose 8, Groq SDK (`openai/gpt-oss-120b`)**.

---

## Key Features
1. **Adaptive Interview Engine**: Real-time difficulty adjustment (`Easy` / `Medium` / `Hard`), prompt-injection isolation, atomic anti-double-submit locking, configurable question count (`5` / `8` / `10`), skip/repeat handling, duplicate-question prevention, and progression reports.
2. **AI Placement Readiness Engine**: Combines resume PDF/text analysis, interview metrics, and server-side skill assessments (`SkillQuiz`) into weighted readiness scores, track-specific roadmaps (`internship`, `fresher`, `experienced`), configurable scoring rules, and 25-snapshot evolution history.
3. **AI Recruiter Simulator**: DB-backed `CompanyProfile` collection seeded with `Google`, `Amazon`, `Microsoft`, `TCS`, `Infosys`, and `Startup` profiles, editable by Administrators.
4. **Peer Challenge Arena**: Daily and weekly AI-generated challenges (`HR`, `Technical`, `Aptitude`, `Domain-Specific`) with server-side timed scoring, one attempt per challenge, ranks (`Bronze`–`Diamond`), badges, daily streaks, and leaderboards.
5. **Enterprise Authentication Security**: `httpOnly` `SameSite=Lax` cookie JWTs, email verification & 15-minute password reset tokens (TTL-indexed), strong password validation & reuse blocking, account lockout, single-device session enforcement, AES-256-GCM metadata encryption, `helmet` CSP, and rate limiting.
6. **Role-Based Access Control (RBAC)**: Scalable permission matrix for `student`, `mentor`, `admin`, and custom roles; `MentorAssignment` scoping; maintenance mode (`503`); audit logging; and Next.js edge `middleware.ts` + `<ProtectedRoute>` guards.

---

## Setup Steps

### 1. Server
```bash
cd server
npm install
cp .env.example .env
# Fill in MONGO_URI, JWT_SECRET, ENCRYPTION_KEY, GROQ_API_KEY, and SMTP credentials
npm run dev
```

### 2. Client
```bash
cd client
npm install
# Optional: set NEXT_PUBLIC_API_URL=http://localhost:5000 in client/.env.local
npm run dev
```

### 3. Tests
```bash
cd server
npm test
```

---

## Environment Variables (`server/.env.example`)
| Variable | Description |
|---|---|
| `PORT` | Express API port (default `5000`) |
| `NODE_ENV` | `development`, `production`, or `test` |
| `CLIENT_URL` | Allowed CORS origin (e.g. `http://localhost:3000`) |
| `MONGO_URI` | MongoDB connection string |
| `JWT_SECRET` | Secret for signing session JWTs (required at startup) |
| `ENCRYPTION_KEY` | Key for AES-256-GCM encryption (required at startup) |
| `GROQ_API_KEY` | Groq API key for `openai/gpt-oss-120b` |
| `BOOTSTRAP_ADMIN_TOKEN` | Optional one-time token required to claim first admin |
| `DEV_RETURN_TOKENS` | Set `true` only with `NODE_ENV=development` to return verification/reset links in JSON |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Nodemailer SMTP settings |

---

## Roles & Permissions Matrix

| Permission | `student` | `mentor` | `admin` |
|---|:---:|:---:|:---:|
| `interview:create`, `interview:read_own` | ✓ | — | ✓ |
| `placement:read_own`, `placement:manage_own` | ✓ | — | ✓ |
| `resume:analyze` | ✓ | — | ✓ |
| `arena:play` | ✓ | — | ✓ |
| `arena:manage` | — | — | ✓ |
| `mentor:feedback_read` | ✓ | ✓ | ✓ |
| `mentor:students_read`, `mentor:feedback_write` | — | ✓ | ✓ |
| `interview:read_all`, `placement:read_all` | — | optional override | ✓ |
| `security:manage_own` | ✓ | ✓ | ✓ |
| `admin:users_manage`, `admin:activity_read`, `admin:settings_manage`, `admin:roles_manage` | — | — | ✓ |

---

## API Routes
- **Auth (`/api/auth`)**: `POST /register`, `POST /verify-email`, `POST /resend-verification`, `POST /login`, `POST /logout`, `POST /forgot-password`, `POST /reset-password`, `POST /change-password`, `GET /me`, `POST /bootstrap-admin`, `GET /security`, `DELETE /sessions/:sessionId`, `POST /sessions/revoke-others`, `POST /security/alerts/:alertId/acknowledge`
- **Interviews (`/api/interviews`)**: `GET /companies`, `POST /start`, `POST /submit-answer`, `GET /`, `GET /:id`
- **Placement (`/api/placement`)**: `GET /readiness`, `POST /evaluate`, `PUT /settings`, `POST /skill-assessment/questions`, `POST /skill-assessment/submit`
- **Resume (`/api/resume`)**: `POST /analyze`
- **Arena (`/api/arena`)**: `GET /challenges`, `GET /challenges/:id`, `POST /challenges/:id/submit`, `GET /leaderboard`, `GET /me`, `GET /admin/challenges`, `POST /admin/challenges`, `PATCH /admin/challenges/:id`
- **Mentor (`/api/mentor`)**: `GET /my-feedback`, `GET /students`, `GET /students/:studentId`, `POST /feedback`
- **Admin (`/api/admin`)**: `GET /users`, `PATCH /users/:userId`, `GET /activity`, `GET /settings`, `PUT /settings`, `PUT /roles`, `DELETE /roles/:roleName`, `GET /mentor-assignments`, `POST /mentor-assignments`, `DELETE /mentor-assignments/:id`, `GET /companies`, `POST /companies`, `PUT /companies/:id`, `DELETE /companies/:id`
