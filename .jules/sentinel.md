## 2024-04-06 - XSS in Metrics and Notes Rendering
**Vulnerability:** User-controlled strings (e.g. `config.label` and `error.message`) were directly injected into `innerHTML` using template literals in `backend/static/app.js` (lines 987, 1066, 2268), posing a DOM-based Cross-Site Scripting (XSS) risk.
**Learning:** In vanilla JS apps, injecting data into `innerHTML` via template strings is a common vector. While `textContent` is preferred, when mixing tags, a helper like `escapeHtml()` must be explicitly called on the variables before interpolation.
**Prevention:** Always use `escapeHtml()` or `textContent` for dynamic values inside DOM components rendering logic, especially error messages or status labels derived from APIs.
## 2024-04-06 - Incomplete Session Clearing on Logout
**Vulnerability:** The `/logout` endpoint in `backend/main.py` was only using `request.session.pop('user', None)`. This leaves other session data intact, creating a session fixation and state pollution risk.
**Learning:** In frameworks like Starlette/FastAPI, manually popping individual keys from the session is insufficient for a secure logout. An attacker could potentially pre-populate a session cookie with other stateful data that persists across a victim's login/logout cycle.
**Prevention:** Always use `request.session.clear()` to completely destroy the session state upon logout.
## 2024-04-06 - SSRF Vulnerability via URL Redirects
**Vulnerability:** The application was susceptible to Server-Side Request Forgery (SSRF) when downloading files (e.g. ElevenLabs Podcast Driver processing URLs via `httpx.AsyncClient` where `follow_redirects` was set to True) because it allowed arbitrary domains internally or maliciously provided redirects.
**Learning:** Using basic tools with `follow_redirects=True` fails to evaluate the IP space to which redirects lead. An attacker could bypass SSRF IP filters by sending an initial public domain that redirects internally (e.g., `169.254.169.254`).
**Prevention:** Turn off auto-redirects (`follow_redirects=False`) and manually trace locations via `urllib.parse.urljoin`, explicitly validating each step with an IP validator module that resolves hosts and checks against private, local, and unspecified ranges (e.g. `_resolve_and_validate_ip`). Ensure a tight redirect loop limit (e.g. 5 redirects max) to prevent infinite routing traps.
