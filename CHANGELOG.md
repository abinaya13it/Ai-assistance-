# Changelog

## [Unreleased] - 2026-12-15

### Phase 0: Secrets & Startup Hardening
- Added `server/.env.example` with all required environment variables and updated `server/.gitignore` (`!.env.example`).
- Removed hardcoded encryption key fallback in `server/src/utils/security.js`; added `assertSecurityEnv()` invoked on server startup.

### Phase 1: Peer Challenge Arena
- Added `Challenge`, `ChallengeAttempt` (unique `{ userId, challengeId }`), and `UserArenaStats` models.
- Added `server/src/services/arenaService.js` with `node-cron` + lazy generation, server-side time-bonus scoring, rank tiers (`Bronze`–`Diamond`), badges, streaks, and rank history.
- Added `/api/arena/*` endpoints, `arena:play` / `arena:manage` RBAC permissions, `ARENA` audit category, `/arena` frontend page, and Navbar link.

### Phase 2: Enterprise Security Hardening
- Replaced JWT-based skill quiz with server-side `SkillQuiz` model (TTL index + atomic `used` check).
- Added `server/src/utils/mailer.js` (`nodemailer`) and `AuthToken` TTL model; gated dev token return behind `NODE_ENV=development && DEV_RETURN_TOKENS=true`.
- Added `helmet` (with CSP), `express-rate-limit`, strict CORS (`CLIENT_URL`, `credentials: true`), `trust proxy: 1`, and `req.ip` tracking.
- Eliminated email enumeration across `/register`, `/resend-verification`, and `/login` (with dummy bcrypt compare).
- Enforced password expiry (`403 PASSWORD_EXPIRED`) in `protect` middleware.
- Made `bootstrapAdmin` atomic with `SystemSettings.adminBootstrapped` and `BOOTSTRAP_ADMIN_TOKEN`.
- Migrated JWT transport from `localStorage` to `httpOnly`, `SameSite=Lax` cookies (`auth_token`) and added Next.js CSP headers.

### Phase 3: RBAC Enhancements
- Protected `admin` role permissions from lockout and prevented deletion of built-in roles.
- Enforced `maintenanceMode` (`503`) for non-admin users.
- Added role validation on `User.role` and `MentorAssignment` scoping for mentors.
- Added `client/middleware.ts` cookie gate for protected routes.

### Phase 4: Interview & AI Engine Hardening
- Added domain, company, and 4000-char answer validation, Groq retry/fallback wrappers, atomic `isSubmitting` anti-double-submit lock, configurable question count (`5`/`8`/`10`), and prompt-injection delimiters.
- Migrated company profiles to `CompanyProfile` MongoDB collection with Admin CRUD.
- Hardened `resumecontroller.js` and `placementcontroller.js` domain/prompt handling.

### Phase 5 & 6: Responsive Design, Validation, Tests, & Docs
- Updated `layout.tsx` viewport, `globals.css` mobile/a11y rules, `Navbar.tsx` (`lg:` breakpoint + accessible drawer), `InputBox.tsx` auto-growing textarea, `ChatContainer.tsx` auto-scroll/wrapping, `InterviewContent.tsx` `100dvh` layout, and `admin/page.tsx` mobile card views.
- Fixed ESLint errors/warnings and renamed page components (`DashboardPage`, `InterviewPage`).
- Added Zod validation (`server/src/middleware/validate.js`), central error handler, Jest + Supertest suite (`server/tests/security-rbac-arena.test.js`), `README.md`, and `CHANGELOG.md`.
