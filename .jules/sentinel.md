## 2024-04-06 - XSS in Metrics and Notes Rendering
**Vulnerability:** User-controlled strings (e.g. `config.label` and `error.message`) were directly injected into `innerHTML` using template literals in `backend/static/app.js` (lines 987, 1066, 2268), posing a DOM-based Cross-Site Scripting (XSS) risk.
**Learning:** In vanilla JS apps, injecting data into `innerHTML` via template strings is a common vector. While `textContent` is preferred, when mixing tags, a helper like `escapeHtml()` must be explicitly called on the variables before interpolation.
**Prevention:** Always use `escapeHtml()` or `textContent` for dynamic values inside DOM components rendering logic, especially error messages or status labels derived from APIs.
## 2024-04-06 - Incomplete Session Clearing on Logout
**Vulnerability:** The `/logout` endpoint in `backend/main.py` was only using `request.session.pop('user', None)`. This leaves other session data intact, creating a session fixation and state pollution risk.
**Learning:** In frameworks like Starlette/FastAPI, manually popping individual keys from the session is insufficient for a secure logout. An attacker could potentially pre-populate a session cookie with other stateful data that persists across a victim's login/logout cycle.
**Prevention:** Always use `request.session.clear()` to completely destroy the session state upon logout.
## 2024-06-16 - SSRF in Podcast Audio Driver via Redirects
**Vulnerability:** The ElevenLabs podcast driver (`backend/podcast_drivers/elevenlabs.py`) fetched source audio via URLs using `httpx.AsyncClient(follow_redirects=True)` without validating the IP of redirected targets, exposing an SSRF risk.
**Learning:** Even if the initial hostname is validated for SSRF, using HTTP clients with automatic redirect following defeats the purpose, as an attacker can control a public server to redirect to internal or private endpoints (e.g., 169.254.169.254).
**Prevention:** Always use `follow_redirects=False` with a manual redirect loop. At each redirect iteration, extract the `Location` header, safely resolve relative URLs, parse the new hostname, and validate its resolved IP against a blocklist before continuing.
