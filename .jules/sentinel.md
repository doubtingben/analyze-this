## 2024-04-06 - XSS in Metrics and Notes Rendering
**Vulnerability:** User-controlled strings (e.g. `config.label` and `error.message`) were directly injected into `innerHTML` using template literals in `backend/static/app.js` (lines 987, 1066, 2268), posing a DOM-based Cross-Site Scripting (XSS) risk.
**Learning:** In vanilla JS apps, injecting data into `innerHTML` via template strings is a common vector. While `textContent` is preferred, when mixing tags, a helper like `escapeHtml()` must be explicitly called on the variables before interpolation.
**Prevention:** Always use `escapeHtml()` or `textContent` for dynamic values inside DOM components rendering logic, especially error messages or status labels derived from APIs.
## 2024-04-06 - Incomplete Session Clearing on Logout
**Vulnerability:** The `/logout` endpoint in `backend/main.py` was only using `request.session.pop('user', None)`. This leaves other session data intact, creating a session fixation and state pollution risk.
**Learning:** In frameworks like Starlette/FastAPI, manually popping individual keys from the session is insufficient for a secure logout. An attacker could potentially pre-populate a session cookie with other stateful data that persists across a victim's login/logout cycle.
**Prevention:** Always use `request.session.clear()` to completely destroy the session state upon logout.

## 2024-06-09 - [Sentinel: Fix SSRF vulnerability during audio chunk download]
**Vulnerability:** In `backend/podcast_drivers/elevenlabs.py`, the `_read_source_audio_bytes` method fetched remote audio files with `httpx` and `follow_redirects=True`, rendering it vulnerable to Server-Side Request Forgery (SSRF) since redirects could lead the backend to request arbitrary internal IPs.
**Learning:** Automatically following redirects via HTTP clients bypasses initial hostname/IP validation, potentially giving an attacker the ability to access loopback/private/internal metadata IPs if they provide a URL that returns a malicious `Location` header redirect.
**Prevention:** To prevent SSRF when fetching remote files, disable automatic redirects (`follow_redirects=False`) in the HTTP client. Implement a manual loop to follow the redirect `Location` header up to a specific limit (e.g., 5 times). During each iteration, safely resolve and validate the new target hostname against an IP allow/blocklist (e.g. `_resolve_and_validate_ip`) before dispatching the request. Avoid infinite loops by tracking redirect depths, and handle relative URLs securely using `urllib.parse.urljoin`.
