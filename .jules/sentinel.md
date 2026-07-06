## 2024-04-06 - XSS in Metrics and Notes Rendering
**Vulnerability:** User-controlled strings (e.g. `config.label` and `error.message`) were directly injected into `innerHTML` using template literals in `backend/static/app.js` (lines 987, 1066, 2268), posing a DOM-based Cross-Site Scripting (XSS) risk.
**Learning:** In vanilla JS apps, injecting data into `innerHTML` via template strings is a common vector. While `textContent` is preferred, when mixing tags, a helper like `escapeHtml()` must be explicitly called on the variables before interpolation.
**Prevention:** Always use `escapeHtml()` or `textContent` for dynamic values inside DOM components rendering logic, especially error messages or status labels derived from APIs.
## 2024-04-06 - Incomplete Session Clearing on Logout
**Vulnerability:** The `/logout` endpoint in `backend/main.py` was only using `request.session.pop('user', None)`. This leaves other session data intact, creating a session fixation and state pollution risk.
**Learning:** In frameworks like Starlette/FastAPI, manually popping individual keys from the session is insufficient for a secure logout. An attacker could potentially pre-populate a session cookie with other stateful data that persists across a victim's login/logout cycle.
**Prevention:** Always use `request.session.clear()` to completely destroy the session state upon logout.
## 2024-04-06 - SSRF in Podcast Audio Download
**Vulnerability:** External audio downloading in `backend/podcast_drivers/elevenlabs.py` used `httpx.AsyncClient` with `follow_redirects=True`, opening up a Server-Side Request Forgery (SSRF) bypass where an attacker could serve a redirect to an internal IP (like `169.254.169.254` AWS metadata or `127.0.0.1`).
**Learning:** Framework features like automatic redirect following (`follow_redirects=True`) in HTTP clients bypass manual initial IP checks in SSRF protections because they do not re-verify the subsequent hostnames resolved during redirect chains.
**Prevention:** Always use `follow_redirects=False` in HTTP clients that fetch user-controlled external resources. Implement a manual redirect loop with bounded iterations that extracts and validates the hostname against a whitelist or blacklist function (like `_resolve_and_validate_ip`) before executing each subsequent request. Securely resolve relative URLs using `urllib.parse.urljoin`.
