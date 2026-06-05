## 2024-04-06 - XSS in Metrics and Notes Rendering
**Vulnerability:** User-controlled strings (e.g. `config.label` and `error.message`) were directly injected into `innerHTML` using template literals in `backend/static/app.js` (lines 987, 1066, 2268), posing a DOM-based Cross-Site Scripting (XSS) risk.
**Learning:** In vanilla JS apps, injecting data into `innerHTML` via template strings is a common vector. While `textContent` is preferred, when mixing tags, a helper like `escapeHtml()` must be explicitly called on the variables before interpolation.
**Prevention:** Always use `escapeHtml()` or `textContent` for dynamic values inside DOM components rendering logic, especially error messages or status labels derived from APIs.
## 2024-04-06 - Incomplete Session Clearing on Logout
**Vulnerability:** The `/logout` endpoint in `backend/main.py` was only using `request.session.pop('user', None)`. This leaves other session data intact, creating a session fixation and state pollution risk.
**Learning:** In frameworks like Starlette/FastAPI, manually popping individual keys from the session is insufficient for a secure logout. An attacker could potentially pre-populate a session cookie with other stateful data that persists across a victim's login/logout cycle.
**Prevention:** Always use `request.session.clear()` to completely destroy the session state upon logout.

## 2025-06-05 - [SSRF via Async HTTP Requests]
**Vulnerability:** Asynchronous HTTP requests using `httpx.AsyncClient` with `follow_redirects=True` allowed Server-Side Request Forgery (SSRF) bypasses.
**Learning:** Even if the initial URL's IP is validated against an allowed list, `httpx` automatically follows redirects to potentially internal or restricted IPs (e.g., `127.0.0.1` or `169.254.169.254`) without re-validating the redirected IP address.
**Prevention:** Always use `follow_redirects=False` for external network requests, manually track the `Location` header in a redirect loop (limit the number of redirects to prevent infinite loops), securely resolve relative redirect URLs using `urllib.parse.urljoin`, and validate the hostname IP using `_resolve_and_validate_ip` on *every* redirect before executing the request.
