# Feature matrix

Research baseline, 28 November 2026 IST. Reference features are public descriptions. Application status for every row is planned and unverified at runtime.

## Reference comparison and feasibility

| Area | Cheating Daddy | Cluely | Proposed scope and classification |
| --- | --- | --- | --- |
| Setup and deployment | Public repository and desktop downloads. README describes Gemini key setup. Later release notes describe local llama.cpp and whisper.cpp | Desktop download and enterprise onboarding. Internal architecture undisclosed | BYOK setup, separate capability test and local settings. Supported with limitations by account |
| Streaming assistance | README describes contextual prompts and Gemini Live. Release notes show implementation has changed | Documents contextual suggestions and shortcuts | Gemini and Groq streaming chat. Fully supported at API level for eligible text models |
| Voice capture | README distinguishes macOS system audio, Windows loopback and Linux microphone | Advertises meeting transcription and direct recording without a meeting bot | Microphone and platform-dependent loopback. Requires platform-specific implementation. Groq STT uses audio files and supports incremental transcription through local segmentation |
| Screen context | README documents screen capture | Product page shows screen context | Explicit screenshot selection and attachment. Requires platform-specific capture. Gemini and supported Groq vision models accept images |
| Overlay and shortcuts | README documents always-on-top and shortcut controls | Shows a compact overlay and keyboard invocation | Compact and expanded desktop surface, command palette and configurable shortcuts. Requires local and platform-specific implementation |
| Profiles and guidance | Several preset profiles | Documents personal and enterprise customization | Six modes, session isolation, custom instructions and user-reviewed outputs. Requires local processing and eligible chat model |
| Notes and follow-ups | Release and project pages describe live assistance. Full notes workflow unverified | Advertises notes, summaries and next steps | Summaries, decisions and action items derived from transcript. Supported with limitations tied to context and quota |
| Memory and knowledge | Provider and storage behavior vary by release. Full data model unverified | Documents knowledge bases, personalization and enterprise sync | Local structured records, voice profile, answer edits, retrieval, history and exports. Requires local processing. Team sync requires additional infrastructure |
| Document understanding | Full format and indexing support unverified | Documents a knowledge workflow. Parser details undisclosed | Local text extraction and indexing, followed by bounded cloud context when authorized. Requires local processing |
| Enterprise operations | Public project and local runtime options | Enterprise analytics, support, and knowledge sync described | Individual local-first deployment. Central administration or shared analytics requires additional infrastructure |
| Capture privacy | Overlay behavior documented. External capture claims unverified | Advertises screen-share invisibility. Product claim unverified by us | Native content protection evaluated per platform, with separate Presenter Mode. Requires platform-specific implementation |

References: [Cheating Daddy site](https://cheatingdaddy.com/) · [Repository and GPL-3.0 identifier](https://github.com/sohzm/cheating-daddy) · [Release history](https://github.com/sohzm/cheating-daddy/releases) · [Cluely site](https://cluely.com/) · [Cluely guide](https://docs.cluely.com/)

## Provider capability and quota

| Capability | Gemini Developer API | GroqCloud | Implementation |
| --- | --- | --- | --- |
| Streamed text | Eligible free-tier models | Free-plan eligible chat models | Probe selected model and surface provider, model and request state |
| Screenshot analysis | Image-capable Gemini models | Selected vision models, subject to availability and limits | Route by verified capability |
| Audio and live sessions | Audio input and Live API exist. Free-tier eligibility depends on model | Whisper transcription endpoint. Free plan limit documented as 25 MB per file | Probe Gemini Live separately. Baseline is bounded chunked transcription using Groq |
| Rate limits | Active limits depend on model and project. AI Studio is authoritative | Model-specific request, token and audio quotas. Rate-limit values can be read from response headers where available | Track local observed usage. Respect retry windows and expose exhausted or degraded states |
| Data handling | Unpaid service terms can permit use of submitted content to improve products, subject to stated regional and service terms | Data controls and retention policies are product-specific | Explain the active provider's data terms before sending audio, screenshots or imported documents |
| Offline AI | Cloud request required | Cloud request required | Optional local provider such as Ollama, pending hardware and capability tests |

Sources: [Gemini pricing](https://aistudio.google.com/docs/pricing) · [Gemini limits](https://aistudio.google.com/docs/rate-limits) · [Gemini Live](https://aistudio.google.com/docs/live-api) · [Gemini terms](https://aistudio.google.com/docs/terms) · [Groq limits](https://console.groq.com/docs/rate-limits) · [Groq text chat](https://console.groq.com/docs/text-chat) · [Groq speech to text](https://console.groq.com/docs/speech-to-text) · [Groq vision](https://console.groq.com/docs/vision) · [Groq data policies](https://console.groq.com/docs/your-data)

## Desktop capability expectations

| Platform | Audio and screen | Expected capture protection | Runtime evidence |
| --- | --- | --- | --- |
| Windows 10 2004+ and Windows 11 | Desktop acquisition, microphone and supported loopback | Implemented via Electron. Exclusion depends on the capture path and desktop composition | Unverified |
| Earlier Windows | Support depends on Electron | Implemented legacy masking through the same Electron API | Unverified |
| macOS | Separate microphone and screen permissions | Implemented partial protection via Electron. ScreenCaptureKit can still capture Halo. Window-share guidance and the floating window hide shortcut provide a fallback | Unverified |
| Linux X11 | Microphone baseline. Screen and loopback vary by desktop stack | Native protection unavailable through Electron's API | Not applicable |
| Linux Wayland | Desktop capture depends on PipeWire and the compositor portal | Native protection unavailable through Electron's API | Not applicable |

Sources: [Electron BrowserWindow](https://www.electronjs.org/docs/latest/api/browser-window#winsetcontentprotectionenable-macos-windows) · [Electron desktop capture](https://www.electronjs.org/docs/latest/api/desktop-capturer) · [Microsoft display affinity](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setwindowdisplayaffinity)
