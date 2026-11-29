# Render Free deployment profile

## Decision
Use Render Free for the user-facing dashboard only. Keep the existing Cloudflare Worker + D1 as the API and durable metadata layer. Keep FFmpeg, transcription, translation, rendering, and media storage on the local Windows worker.

## Why this split is required
- Render Free web services provide 512 MB RAM and 0.1 CPU and spin down after 15 minutes without inbound traffic; wake-up can take about one minute.
- Render Free filesystems are ephemeral. Any local files can disappear on restart, redeploy, or spin-down.
- Render Free web services do not provide persistent disks, background workers, cron jobs, one-off jobs, SSH, or multiple instances.
- Free Render Postgres expires 30 days after creation, so it is not suitable as Ta2lk's permanent database.
- A Render Static Site is preferable for a static dashboard because it does not need an always-on Node process.

## Target topology
1. Render Static Site: serves the dashboard HTML/CSS/JS.
2. Cloudflare Worker: owns authenticated API endpoints and Cloudflare Access identity verification.
3. Cloudflare D1: stores rights records, jobs, approvals, audit events, and metadata.
4. Local Windows worker: processes licensed source media with FFmpeg, Whisper, and Ollama; reports metadata and artifact hashes to the API.
5. Publishing: manual after explicit owner approval.

## Important integration gate
The current frontend calls relative paths such as `/api/chat`, and the current API is a Cloudflare Worker that expects Cloudflare Access JWT headers. Moving the frontend to a separate Render hostname is not a one-line deploy: it requires an explicit API origin, correct CORS policy, and a tested Cloudflare Access authentication flow. Do not solve this by putting a Cloudflare API token, D1 credential, or service secret in browser JavaScript.

Before creating the Render service, confirm the intended public hostname and how the Cloudflare Access application will protect it. If no custom domain or compatible Access flow is configured, keep the current Cloudflare-hosted frontend until the authentication integration is implemented.

## Render service settings when the integration gate is cleared
- Service type: Static Site (preferred).
- Repository: `ta2lk/llm-chat-app-template`.
- Branch: `feature/ta2lk-video-intelligence-v1` for preview.
- Publish directory: `public` (after the frontend API-origin integration is implemented).
- Do not configure Render Postgres, persistent disks, cron jobs, or background workers for the free deployment.
- If a Free Web Service is temporarily used, keep it stateless and lightweight; expect cold starts after idle periods.

## Never run on Render Free
- FFmpeg video rendering or transcoding.
- Whisper/faster-whisper model inference.
- Ollama or local LLM model hosting.
- Downloading or buffering large video files.
- Long-running queues, scheduled daily production, or autonomous publishing.
- SQLite or media files stored on the instance filesystem.

## Daily production model
Render displays the queue and approval state. The local workstation checks for authorized jobs when online, processes one job at a time, and uploads only small metadata/status updates to the Cloudflare API. If the workstation is offline, jobs remain queued; no fake promise of 3 completed videos/day is made.

## Official references
- https://render.com/docs/free
- https://render.com/docs/compute-plans
- https://render.com/docs/cronjobs

The profile is documentation-only at this stage; no Render service has been created or connected. Frontend/API authentication must be implemented and tested before deploying the dashboard to a separate Render hostname.
