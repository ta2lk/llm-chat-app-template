# Local video worker

This folder will contain the local Windows media-processing CLI. It is deliberately separate from the Cloudflare Worker: FFmpeg and local speech models process video on the workstation; the Cloudflare API stores metadata and approval state.

## Planned requirements
- Node.js 24
- FFmpeg and ffprobe available on PATH
- Ollama running locally with a quantized Qwen instruct model
- faster-whisper or whisper.cpp installed locally (CPU fallback supported)

## Planned commands
- `npm run vi:doctor` — check local dependencies and workspace permissions
- `npm run vi:process -- --job <id>` — process one rights-cleared job
- `npm run vi:render -- --job <id>` — render and run technical quality checks
- `npm run vi:package -- --job <id>` — assemble the approval/publishing package

Do not add a download command for arbitrary Instagram/TikTok URLs. The source media must be supplied through an authorized workflow and a verified rights grant. The worker must refuse processing when the rights record is missing, expired, revoked, or does not cover editing, translation, and the intended destination.

Media files, credentials, and local configuration are excluded from Git. Commit only source code, tests, and example configuration.