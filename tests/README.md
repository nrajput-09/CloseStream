# CloseStream Test & Security Suite

Comprehensive pre-release verification suite covering backend authorization/security, concurrency races, WebSocket isolation, frontend parsers/XSS hardening, two-context Playwright E2E flows, and k6 load/abuse tests.

## Layout

| Path | Runner | Purpose |
| --- | --- | --- |
| `tests/backend/conftest.py` | `pytest` | Async ASGI test client & two-user/server fixtures against a live Postgres + Redis test environment. |
| `tests/backend/test_authz_matrix.py` | `pytest` | Unauthenticated 401 sweep across protected routes, IDOR/BOLA checks, role hierarchy, channel overrides, onboarding escalation, cross-tenant report IDOR, and admin-only endpoints. |
| `tests/backend/test_security_tokens_and_inputs.py` | `pytest` | Token lifecycle (expired, tampered, `alg=none`, query string, revoked session, refresh reuse detection), 2FA pending-token binding & disable re-auth, rate limits, SQLi/XSS/path traversal/oversized body, open-redirect URL checks, and pagination bounds. |
| `tests/backend/test_concurrency.py` | `pytest` | Parallel invite `max_uses=1`, parallel single-choice poll votes, parallel refresh rotation, and parallel 2FA recovery-code redemption. |
| `tests/backend/test_websocket_security.py` | `pytest` | Auth timeout, query-string rejection, unauthorized channel/DM subscribe, WebRTC `signal` room isolation, watch-party host-only lock / URL sanitization / queue cap, and oversized/malformed frame handling. |
| `tests/frontend/security_and_parsers.test.ts` | `vitest` | XSS neutralization, markdown/code placeholder collision, custom emoji `<img>` + URL regression, `isSafeUrl`/`isSafeHttpUrl`, dangerous upload extensions, CSPRNG TOTP recovery codes, slash-command parser & duration clamping, permission bitmasks, and watch-party sync math. |
| `tests/e2e/closestream.spec.ts` | `playwright` | Two-context browser suite: auth, server creation, invite join, realtime chat, edit/delete, reaction, thread, poll, watch-party sync, voice room join, permission-denied UI, session expiry, and mobile viewport smoke check. |
| `tests/load/closestream_k6.js` | `k6` | Load/abuse test for login, message send, WebSocket fan-out, and watch-party reaction/playback burst with pass/fail thresholds. |

## Running Locally

### 1. Frontend unit/security tests (runs offline)
```bash
npm test
npm run lint
npm run build
```

### 2. Backend tests (requires Postgres 16 + Redis 7)
```bash
cd backend
export ENV=development
export JWT_SECRET="ci-only-secret-key-minimum-32-characters-long"
export TOTP_ENCRYPTION_KEY="$(python3 -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())')"
export DATABASE_URL="postgresql+asyncpg://closestream:ci_test_only_password@localhost:5432/closestream_test"
export REDIS_URL="redis://localhost:6379/0"
export COOKIE_SECURE="false"
alembic upgrade head
pytest ../tests/backend -v
```

### 3. Two-context E2E tests
```bash
npx playwright install --with-deps chromium
npx playwright test tests/e2e/closestream.spec.ts
```

### 4. Load & abuse testing (k6)
```bash
BASE_URL=http://localhost:8000 WS_URL=ws://localhost:8000 k6 run tests/load/closestream_k6.js
```

### 5. Security scanners (CI parity)
```bash
npm audit --audit-level=high
pip-audit -r backend/requirements.txt
ruff check backend/app tests/backend
mypy backend/app
bandit -r backend/app -ll
semgrep --config p/owasp-top-ten --config p/python --config p/typescript --config p/react --error .
gitleaks detect --source . --redact
trivy fs --severity HIGH,CRITICAL --exit-code 1 .
```

## Notes
- Backend tests import `app` from `backend/`. `tests/backend/conftest.py` automatically prepends `backend/` to `sys.path`.
- In this sandbox environment, only `npm test`, `npm run lint`, and `npm run build` are executable locally. Docker, Postgres, Redis, `pytest`, Playwright browsers, `k6`, and external scanners are marked as **unverified** in `/SECURITY_REPORT.md` and `/QA_REPORT.md` until executed in CI or a staging environment.
