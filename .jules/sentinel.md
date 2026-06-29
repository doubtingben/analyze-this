## 2024-04-06 - XSS in Metrics and Notes Rendering
**Vulnerability:** User-controlled strings (e.g. `config.label` and `error.message`) were directly injected into `innerHTML` using template literals in `backend/static/app.js` (lines 987, 1066, 2268), posing a DOM-based Cross-Site Scripting (XSS) risk.
**Learning:** In vanilla JS apps, injecting data into `innerHTML` via template strings is a common vector. While `textContent` is preferred, when mixing tags, a helper like `escapeHtml()` must be explicitly called on the variables before interpolation.
**Prevention:** Always use `escapeHtml()` or `textContent` for dynamic values inside DOM components rendering logic, especially error messages or status labels derived from APIs.
## 2024-04-06 - Incomplete Session Clearing on Logout
**Vulnerability:** The `/logout` endpoint in `backend/main.py` was only using `request.session.pop('user', None)`. This leaves other session data intact, creating a session fixation and state pollution risk.
**Learning:** In frameworks like Starlette/FastAPI, manually popping individual keys from the session is insufficient for a secure logout. An attacker could potentially pre-populate a session cookie with other stateful data that persists across a victim's login/logout cycle.
**Prevention:** Always use `request.session.clear()` to completely destroy the session state upon logout.
## 2024-04-06 - SSRF Bypass via Redirects in ElevenLabs Downloader
**Vulnerability:** The `ElevenLabsPodcastAudioDriver._read_source_audio_bytes` method used `httpx.AsyncClient(follow_redirects=True)` without re-validating the resolved IP addresses of redirect destinations, allowing Server-Side Request Forgery (SSRF) bypass to internal network IPs via a malicious HTTP 302 redirect.
**Learning:** Automatic redirect following circumvents initial host validation (like `socket.gethostbyname`). Attackers can host a public endpoint that redirects to an internal IP (e.g. `169.254.169.254`).
**Prevention:** Disable automatic redirects (`follow_redirects=False`) and manually process the `Location` header. Validate every hostname in the redirect chain using the exact same security checks as the initial request.
