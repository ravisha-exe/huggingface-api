# Test report — 27 December 2026

- Syntax checks: 4 JavaScript modules checked.
- Automated regression tests: 21 passed, zero failures.
- Cloudflare live smoke: homepage, health, two distinct public user profiles (julien-c, lysandre), models pagination all responded HTTP 200. No tokens or credentials.
- Production Newman/Postman: 13 requests, 26 assertions, zero failures; 413 ms average (217–1238 ms range for this run).
- Postman covered two users, model page 1 and page 2, datasets, Spaces, model detail, nonexistent user (404), invalid page size (400), profile and error HTML, developer guide and health.
- The final version also verifies that browser pagination preserves custom page size in next-page and sorting links; tested live at limit=2.
- Offline cases include missing or invalid username, true empty repository lists, partial upstream failure, API input validation, rate limiting, upstream 429 and retry-after, upstream redirect rejection, bounded responses, timeout, successful sanitized caching, escape of untrusted text and private/different-owner filtering.
- Actual counts and download metrics are supplied by the public Hugging Face Hub. No invented submission or contribution calendar. No gated file content fetched.
- Upstream rate limits and availability remain external constraints, and this service does not promise unrestricted access.
