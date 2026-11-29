# Ta2lk Video Intelligence — Implementation Plan

## Milestones
### M0 — Repository and environment audit
- Keep existing feature/ta2lk-agent-foundation and draft PR #1 unchanged.
- Build on feature/ta2lk-video-intelligence-v1.
- Inspect the current migration sequence and existing five-table memory schema before adding SQL migrations.
- Check Windows Node.js, FFmpeg/ffprobe, Ollama, and Whisper availability.
- Keep production Worker and production D1 untouched.
- Render Free is limited to the dashboard/presentation tier; do not place video processing or durable state there.

### M1 — Data model and protected API
- Add owner-scoped D1 tables for sources, rights grants, candidates, jobs, assets, approvals, publishing attempts, and audit events.
- Add Access-protected APIs for intake, rights evidence, queue, job status, approval, and rejection.
- Enforce rights validation on the server; reject unlicensed/expired/insufficiently licensed sources before rendering.
- Test state transitions and cross-owner isolation.

### M2 — Local processing worker
- Local CLI claims an authorized job and validates rights before touching media.
- Probe media, transcribe with timestamps, translate locally with Ollama, and create RTL ASS subtitles.
- Render 9:16 MP4 while retaining the original speaker voice and image.
- Write a manifest with input/output SHA-256, model/tool versions, transcript, translation, and license record ID.

### M3 — Quality and approval
- Check duration 30–45 sec, portrait ratio, resolution, audio clipping, subtitle bounds/readability/RTL, and manifest completeness.
- Store metadata in D1; keep media on local disk.
- Build a private approval view showing preview, transcript, translation, rights evidence, attribution, and quality report.
- Bind approval to exact output SHA-256; any changed render requires a new approval.

### M4 — Daily operations
- Generate up to 3 daily jobs, but never fabricate or auto-source licensed clips. If fewer than 3 rights-cleared sources exist, report the shortfall.
- Export MP4 plus caption, attribution, license reference, and audit manifest.
- Keep posting manual in v1; add official publishing APIs only after account eligibility and permissions are confirmed.

## Acceptance criteria
1. An unlicensed source cannot enter rendering.
2. Expired or insufficient permission blocks approval and export.
3. Permission explicitly covers the destination platform and editing/translation; commercial scope is checked when applicable.
4. Every video is 30–45 seconds and 9:16.
5. Original speaker audio/video are retained, except authorized cuts and caption overlays.
6. Arabic subtitles are RTL, readable, and time-aligned.
7. Owner sees rights and quality summaries before approval.
8. Approval is invalidated if the output hash changes.
9. No publishing occurs before explicit owner approval.
10. Data is isolated by Cloudflare Access identity.
11. Production D1 and production Worker remain unchanged during preview development.

## First implementation task
Inspect the existing migration directory and memory schema. Then add the next sequential migration for video-intelligence tables. Do not guess the migration number or overwrite an existing schema.