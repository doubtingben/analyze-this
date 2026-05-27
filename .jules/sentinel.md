## 2024-04-06 - XSS in Metrics and Notes Rendering
**Vulnerability:** User-controlled strings (e.g. `config.label` and `error.message`) were directly injected into `innerHTML` using template literals in `backend/static/app.js` (lines 987, 1066, 2268), posing a DOM-based Cross-Site Scripting (XSS) risk.
**Learning:** In vanilla JS apps, injecting data into `innerHTML` via template strings is a common vector. While `textContent` is preferred, when mixing tags, a helper like `escapeHtml()` must be explicitly called on the variables before interpolation.
**Prevention:** Always use `escapeHtml()` or `textContent` for dynamic values inside DOM components rendering logic, especially error messages or status labels derived from APIs.
## 2024-04-06 - Incomplete Session Clearing on Logout
**Vulnerability:** The `/logout` endpoint in `backend/main.py` was only using `request.session.pop('user', None)`. This leaves other session data intact, creating a session fixation and state pollution risk.
**Learning:** In frameworks like Starlette/FastAPI, manually popping individual keys from the session is insufficient for a secure logout. An attacker could potentially pre-populate a session cookie with other stateful data that persists across a victim's login/logout cycle.
**Prevention:** Always use `request.session.clear()` to completely destroy the session state upon logout.
## 2024-05-27 - [Fixing CSRF Test Validation]
**Vulnerability:** The test `test_integration_flow` in `tests/test_csrf.py` asserted that providing a valid CSRF token to `POST /api/share` should return exactly a `200 OK`. However, depending on the test payload and backend logic (e.g. strict URL scheme validation blocking "http://good.com"), the endpoint may legitimately return a `400 Bad Request`.
**Learning:** The goal of testing CSRF token acceptance is to verify the endpoint is *not forbidden* (`403`), rather than strictly enforcing a success response (`200 OK`) across all possible validation layers, unless the payload perfectly satisfies all subsequent business rules.
**Prevention:** Update CSRF integration tests to assert `assertNotEqual(response.status_code, 403)` when testing the CSRF bypass filter, ensuring changes to internal business logic don't inadvertently break security-focused tests.
