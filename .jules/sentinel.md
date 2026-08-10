## 2024-04-06 - XSS in Metrics and Notes Rendering
**Vulnerability:** User-controlled strings (e.g. `config.label` and `error.message`) were directly injected into `innerHTML` using template literals in `backend/static/app.js` (lines 987, 1066, 2268), posing a DOM-based Cross-Site Scripting (XSS) risk.
**Learning:** In vanilla JS apps, injecting data into `innerHTML` via template strings is a common vector. While `textContent` is preferred, when mixing tags, a helper like `escapeHtml()` must be explicitly called on the variables before interpolation.
**Prevention:** Always use `escapeHtml()` or `textContent` for dynamic values inside DOM components rendering logic, especially error messages or status labels derived from APIs.
## 2024-04-06 - Incomplete Session Clearing on Logout
**Vulnerability:** The `/logout` endpoint in `backend/main.py` was only using `request.session.pop('user', None)`. This leaves other session data intact, creating a session fixation and state pollution risk.
**Learning:** In frameworks like Starlette/FastAPI, manually popping individual keys from the session is insufficient for a secure logout. An attacker could potentially pre-populate a session cookie with other stateful data that persists across a victim's login/logout cycle.
**Prevention:** Always use `request.session.clear()` to completely destroy the session state upon logout.
## 2024-06-13 - SSRF Vulnerability in External Audio Fetching
**Vulnerability:** In `backend/podcast_drivers/elevenlabs.py`, the `_read_source_audio_bytes` function used `httpx.AsyncClient` with `follow_redirects=True` to fetch user-provided URLs. This could allow an attacker to bypass basic input validation by providing a URL that redirects to an internal/private IP address.
**Learning:** Even if a URL looks safe initially, HTTP redirects can be used to perform Server-Side Request Forgery.
**Prevention:** Always use `follow_redirects=False` when fetching user-provided URLs. Implement a manual redirect loop (with a maximum limit) and validate the hostname at each step using a rigorous IP checking function before making the request. Note: this basic validation does not completely prevent TOCTOU DNS rebinding without custom transports.
