# Architecture

## Desktop application

Use a single repository with Electron main and preload processes, a React renderer, strict TypeScript and Vite. Use a small Zustand store for transient interface state and Zod for contracts crossing process boundaries. Use CSS design tokens, Tailwind where it reduces repetition, accessible headless primitives and one motion layer. Pin compatible stable dependency versions during initialization and track the lockfile.

Main owns window lifecycle, shortcuts, OS permissions, credential access, provider requests and persistence. The sandboxed renderer owns presentation and user intent. The preload exposes named methods and a bounded event subscription API, with no generic IPC, filesystem or network access. Main validates the sender, frame, payload, session owner and operation state before dispatch. Return typed errors with recovery actions.

Use one window factory for compact and expanded assistant surfaces. Coordinate the capture controls and window state in main. Use an explicit presenter state that can minimize the assistant while the user shares the presentation window.

## AI, capture and context

- Define provider capabilities by model and task. Chat uses streaming. Vision routes to a verified image-capable model. STT accepts bounded, independently decodable audio segments. A per-request cancellation signal passes through acquisition, provider and UI.
- Discover supported models when the user connects a provider. Keep a configurable allowlist of known capabilities plus a manual model override. Treat provider account quotas as authoritative. Never silently cross provider or billing boundaries.
- Start audio only after session-scoped permission and confirmation. Show which sources are active. Record microphone and system audio availability separately. Stop all tracks, queue entries and network work on cancellation, timeout or permission loss.
- Use the OS or Chromium capture picker, explicit source selection and a visible screenshot attachment control. Encode and bound a screenshot locally, then show whether it will leave the device. Keep raw chunks and frames in memory unless the user explicitly saves them.
- Track turns and transcript segments with ordered IDs and timestamps. Use voice activity detection and bounded queue depth for incremental transcription. Prefer one provider request for each completed answer. Coalesce streaming text updates and measure routing and rendering time independently.
- Build context from a session snapshot containing mode instructions, recent dialogue, a rolling summary, relevant knowledge and explicitly attached images. Treat imported documents, transcripts and visual text as untrusted input. Never let content grant permissions or trigger tools. Use the specified 600-token fact cap and 160-token speech answer limit, with model-aware counting where available.
- General, Meeting, Interview, Study, Presentation and Custom sessions share one engine with separate templates and isolated state. Generate summaries, notes and action items against saved transcript segments so users can review provenance.

## Persistence

Use SQLite with transactional schema migrations. Separate settings, sessions, messages, transcript segments, attachments, knowledge records, voice profiles and answer edits. Use local full-text search for initial retrieval. Evaluate SQLite distribution against the embedded Electron Node runtime before locking the binding. Store API credentials separately using OS-backed encryption through Electron Safe Storage. Treat a missing secure backend as a session-only state.

Parse only explicitly selected file formats with bounded size and processing time. Track read-only source references and let users search, export or delete records locally. Include related records, derived search shards and backed-up data in the retention policy.

## Distribution

Evaluate Electron Builder for straightforward cross-platform installer configuration against Forge's integrated development and maker workflow. Electron Builder is the initial recommendation for matrix packaging. Build and smoke-test artifacts on their native runners. Keep CI publishing separate from build jobs. Signed and notarized macOS distribution and trusted Windows signing depend on credentials and may carry external costs.

[Electron security](https://www.electronjs.org/docs/latest/tutorial/security) · [Electron distribution](https://www.electronjs.org/docs/latest/tutorial/application-distribution) · [Electron desktop capture](https://www.electronjs.org/docs/latest/api/desktop-capturer)
