# Ta2lk Video Intelligence — Architecture v1

## Product contract
- Three 30–45 second Arabic motivational videos per day, target 9:16 / 1080x1920.
- Instagram and TikTok source links are submitted by the operator or discovered through permitted public/official interfaces.
- Preserve the speaker's original face and voice only when documented permission covers reuse, editing, Arabic translation, and each destination platform; include commercial use when relevant.
- Every render requires owner approval before publishing. Rights verification and editorial originality review are separate gates.
- Free-first: local media processing; Cloudflare D1 stores metadata only. Video binaries stay on the workstation.

## Deployment topology
### Render Free — presentation layer only
- Use the Render Static Site defined in `render.yaml` for the dashboard UI; it is free and does not spin down like a Free Web Service.
- Render rewrites `/api/*` to the branch preview Worker so the browser uses a same-origin API path and the Authorization header is forwarded.
- If a Render Free Web Service is required, restrict it to lightweight HTTP/static serving and health checks. The free instance has 512 MB RAM, 0.1 CPU, spins down after 15 minutes without inbound traffic, and has an ephemeral filesystem.
- Do not run FFmpeg, Whisper, Ollama, video downloads, long-running jobs, queues, or scheduled production tasks on Render Free.
- Do not store media, SQLite databases, uploads, or durable job state on the Render filesystem.
- Render Free web services do not support persistent disks, background workers, cron jobs, one-off jobs, SSH, or multiple instances. A free Render Postgres database expires after 30 days; do not use it as the system of record.
- Render frontend-to-API integration requires a configured API origin, CORS, and a verified authentication flow. Do not expose a service-token or D1 credential in browser code. Keep Cloudflare Access/JWT verification at the trusted API boundary.

### Local Windows media worker
- Node.js + TypeScript orchestration.
- FFmpeg and ffprobe for media inspection, trimming, portrait layout, audio handling, subtitles, and MP4 export.
- faster-whisper or whisper.cpp for local timestamped transcription; CPU fallback required.
- Ollama with a quantized Qwen instruct model for English-to-Arabic translation and editorial suggestions.
- ASS subtitles for Arabic RTL captions. Keep source transcript and translated transcript separately.
- Local workspace for source copies, renders, thumbnails, and evidence exports. Never commit media or secrets to Git.

### Cloudflare control plane
- Cloudflare remains the API and persistent metadata control plane even when the UI is hosted on Render. Reuse Worker llm-chat-app-template, D1 binding DB, and Cloudflare Access owner identity.
- D1 stores sources, rights grants, candidates, jobs, asset metadata, approvals, publish attempts, and audit events.
- R2 is optional later; v1 keeps media local and stores only relative paths, hashes, and metadata in D1.
- Do not call paid Workers AI APIs in the critical media pipeline.

### Publishing
- v1 generates an MP4 and a publishing package containing caption, attribution, rights evidence reference, and quality report.
- Publishing stays manual until official Instagram/TikTok API permissions and account eligibility are verified.
- No scraping, access-control bypass, watermark removal, unofficial upload endpoints, or face/voice cloning.

## Pipeline states
submitted → rights_pending → rights_verified → queued → transcribing → translated → editing → quality_check → awaiting_approval → approved → ready_to_publish → published

Exception states: rights_rejected, rights_expired, blocked_quality, rejected_by_owner, failed.

Approval requires an active rights grant covering the exact source, destination platform, editing, translation, and commercial use if applicable; a successful quality report; an originality note describing the added editorial value; and explicit owner approval bound to the rendered asset SHA-256. Any re-render invalidates the previous approval.

## Modules
1. Discovery intake: accept a source URL, platform, creator, speaker, title, and notes; do not bulk-download or scrape.
2. Rights registry: store rights holder, permission evidence, allowed platforms, editing/translation/commercial scope, territory, expiry, and restrictions.
3. Candidate manager: select a licensed excerpt and intended message.
4. Transcription: local speech-to-text with timestamps.
5. Translation: Arabic draft preserving intent, names, and context.
6. Editorial layer: original Arabic analysis/intro/conclusion and a documented value-add note. This does not replace permission.
7. Render worker: preserve original speaker image and voice; add Arabic captions and only licensed/original supporting material.
8. Quality gate: duration, aspect ratio, resolution, audio integrity, subtitle RTL/safe area, missing frames, and rights status.
9. Approval queue: preview, rights summary, attribution, approve/reject.
10. Export package: MP4, caption, attribution, license reference, checksums, and audit manifest.

## Suggested project structure
src/video-intelligence/domain/
src/video-intelligence/api/
src/video-intelligence/services/
src/video-intelligence/repositories/
src/video-intelligence/workers/
scripts/video-worker/src/media/
scripts/video-worker/src/ai/
scripts/video-worker/src/quality/
scripts/video-worker/src/storage/
docs/video-intelligence/

## Security and non-goals
- D1 is metadata-only; keep media binaries local.
- Scope every record by the authenticated Cloudflare Access owner identity.
- Use prepared SQL, validation, request limits, and append-only audit events.
- Never store access tokens or passwords in D1, GitHub, logs, or output packages.
- A social-media URL or public post does not establish reuse permission.
- No automatic publishing without owner approval and no claim that cosmetic edits remove copyright or guarantee recommendation eligibility.