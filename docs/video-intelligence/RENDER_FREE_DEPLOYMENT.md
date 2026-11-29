# Ta2lk Render Free deployment profile

## Deployment decision

Use a Render **Static Site** on the free plan for the dashboard only. Keep Cloudflare Worker as the API and authentication authority, Cloudflare D1 as the persistent metadata store, and the Windows workstation as the video-processing machine.

The current preview deployment is intentionally pinned to this branch:
- GitHub branch: `feature/ta2lk-video-intelligence-v1`
- Render blueprint: `render.yaml`
- Cloudflare preview Worker: `https://feature-ta2lk-video-intelligence-v1-llm-chat-app-template.muhamad-rasol-allah1.workers.dev`
- Planned Render origin: `https://ta2lk-video-intelligence.onrender.com`

If Render reports that the site name is unavailable, choose another unique name and update both `RENDER_ORIGIN` in the Worker preview variables and `public/config.js` before deploying.

## Service responsibilities

1. **Render Static Site:** serves `public/` over HTTPS/CDN. No server process, database, secrets, or media files.
2. **Render rewrite:** proxies `/api/*` to the branch preview Worker. This keeps browser API calls same-origin with the Render site and forwards the Authorization header.
3. **Cloudflare Worker:** verifies login, validates short-lived session tokens, serves API routes, and enforces owner identity.
4. **Cloudflare D1:** remains the persistent metadata database. This Render deployment does not migrate, replace, or connect directly to D1.
5. **Windows local worker:** handles FFmpeg, Whisper, Ollama, subtitles, rendering, and local media storage.

## Authentication flow

The Render hostname is not inside the Cloudflare zone, so do not assume that a Cloudflare Access cookie for the Worker hostname will be sent with cross-site browser API requests.

The branch implements a top-level Access login bridge:

1. The Render frontend creates a random state value and navigates to the Worker `/auth/start` endpoint.
2. A Cloudflare Access application protects that exact Worker path and requires the owner's allowed identity.
3. The Worker validates the Cloudflare Access JWT, then signs a 10-minute HMAC session JWT using the `SESSION_SECRET` Worker secret.
4. The Worker redirects to the fixed Render origin and returns the session token in the URL fragment (not a query string).
5. The frontend checks the state value, removes the fragment from browser history, and keeps the token in memory.
6. Browser API calls go to the same-origin Render `/api/*` path. Render rewrites them to the Worker and forwards the Authorization header.
7. The Worker verifies the HMAC, issuer, audience, expiry, and (when present) the exact Render Origin before using the token subject as the D1 owner ID.

The session token is short-lived and held only in JavaScript memory. A page reload or expiry triggers a new Cloudflare Access login. Never store it in localStorage, commit it, or log it.

### Cloudflare Access application scope

Keep Cloudflare Access enabled for the branch preview Worker and restrict it to the owner's approved email identity. Add a **public path override for `/api/*`** to the Access rule that protects this Worker (or the applicable all-Workers rule if that is the rule currently protecting it).

This exception is intentional: Render's server-side rewrite calls the Worker without a browser Access cookie. The Worker itself then requires and verifies the short-lived HMAC Bearer token on API requests. All non-API routes, including `/auth/start`, remain behind Cloudflare Access.

In the Cloudflare Access settings for the Worker, add an override with:
- Behavior: `Public`
- Path pattern: `/api/*`

Do not make the entire Worker public. Do not add a public override for `/auth/start*`. If an account-level Access rule also protects Workers, verify that the more-specific Worker rule with the `/api/*` override takes precedence.

Keep the Access Team Domain and AUD values already configured in the preview Worker variables. Do not expose Access service tokens or D1 credentials to the browser.

## Required one-time configuration

### 1. Create the Render site

1. Sign in to Render and connect the GitHub account that can read `ta2lk/llm-chat-app-template`.
2. Choose **New → Blueprint** and select this repository and branch `feature/ta2lk-video-intelligence-v1`.
3. Render reads the root `render.yaml` and creates a free Static Site named `ta2lk-video-intelligence`.
4. Wait for the first deploy to finish and confirm the assigned HTTPS URL is exactly `https://ta2lk-video-intelligence.onrender.com`.
5. If the URL differs, update the Worker preview `RENDER_ORIGIN` variable and `public/config.js`, then push and redeploy.

No Render environment variables are required. The static frontend contains only the public login endpoint URL.

### 2. Configure the Cloudflare preview Worker

In Cloudflare Dashboard, open the branch preview Worker and its preview environment settings:

- Confirm `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` match the Access application.
- Set `RENDER_ORIGIN` to the exact Render origin, including `https://` and no trailing slash.
- Add a Worker **secret** named `SESSION_SECRET`. Generate at least 32 random bytes locally. Example PowerShell:

```powershell
$bytes = New-Object byte[] 48
[System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
[Convert]::ToBase64String($bytes)
```

Paste the generated value directly into the Cloudflare secret field. Do not send it in chat, put it in GitHub, or add it to Render.

### 3. Configure Cloudflare Access

1. Open Workers & Pages and select the `llm-chat-app-template` Worker.
2. Open its **Access** settings (or the matching Access application if you protect all Workers).
3. Keep the Worker protected and add a public override for the exact path pattern `/api/*`.
4. Keep the default Access policy for `/auth/start` and all other non-API paths.
5. Add an Allow policy for the owner's exact email identity.
6. Confirm the application AUD matches `ACCESS_AUD` in the preview Worker.
7. Save the rule and test the top-level login from the Render site.

Do not create a Cloudflare Access service token for browser use.

## Validation checklist

Do not call the deployment complete until all checks pass:

- [ ] Render Static Site deploy succeeds and serves `/index.html` and `/config.js` over HTTPS.
- [ ] `/api/chat` is rewritten to the branch preview Worker, not returned as a Render 404.
- [ ] Opening the Render site starts the top-level Cloudflare Access login.
- [ ] A disallowed identity cannot obtain a session.
- [ ] A valid owner identity returns to the exact Render origin.
- [ ] A mismatched or missing state value is rejected by the frontend.
- [ ] The session token is not left in the address bar after callback handling.
- [ ] An unauthenticated API request returns 401.
- [ ] A valid session can call the chat API and access only its own D1 records.
- [ ] An expired or modified token returns 401.
- [ ] The production Worker and production D1 remain unchanged.

## Free-tier constraints

Render Static Sites are free and do not spin down like Free Web Services. Render's free static hosting still has workspace bandwidth and build-pipeline limits. Do not switch this project to a Free Web Service unless a server process is genuinely needed.

Never run on Render Free:
- FFmpeg, Whisper/faster-whisper, or Ollama.
- Video downloads, large media buffers, or durable file storage.
- Background workers, cron jobs, or long-running production queues.
- SQLite or a Render Postgres database as the system of record.

Render Free web services have 512 MB RAM, 0.1 CPU, spin down after 15 minutes idle, and use ephemeral filesystems. Free Render Postgres expires after 30 days. These are not suitable for the Ta2lk processing or persistent-data layers.

## Current status

The repository now contains a Render Blueprint, same-origin API rewrite, public frontend configuration, and a Cloudflare Access-to-Render session bridge. The branch preview Worker is deployed by the existing Cloudflare preview workflow.

**Render service creation and the one-time Cloudflare dashboard configuration are not performed by this GitHub change.** They require the account owner to connect GitHub to Render, set the Worker secret, and scope the Access application. Do not claim the Render site is live until the validation checklist is completed.

## Official references

- Render Free limits: https://render.com/docs/free
- Render Static Sites: https://render.com/docs/static-sites
- Render redirects and rewrites: https://render.com/docs/redirects-rewrites
- Render rewrite proxying and forwarded Authorization headers: https://render.com/articles/how-to-proxy-analytics-through-your-own-domain
