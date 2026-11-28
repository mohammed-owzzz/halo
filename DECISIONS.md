# Decisions

| Topic | Proposal and rationale | Status |
| --- | --- | --- |
| Repository | Single package with main, preload, renderer and shared contracts. Avoid separate services for a single desktop binary | Proposed |
| Runtime | Electron, React, strict TypeScript, Vite and SQLite. Choose security-supported versions and verify the SQLite binding in packaged builds | Proposed |
| Provider defaults | Probe model eligibility on user setup. Stream chat, use dedicated STT where available and require approval for any cross-provider transfer | Proposed |
| Local retention | Raw media ephemeral by default, explicit session and document persistence, actionable delete and export | Proposed |
| macOS capture | Establish the public-API baseline and test Presenter Mode first. The prompt permits guidance if the private integration is deferred. Record native add-on compatibility, signing and release risk as a separate decision | Proposed |
| License | Independent implementation with MIT as the proposed project license. Cheating Daddy identifies its project license as GPL-3.0. Review attribution and distribution obligations before incorporating any reference code or assets | Pending owner approval |
| Distribution | Electron Builder as the initial candidate, pending native installer comparison. Signing, publishing credentials and installer trust targets remain open | Proposed |
| Branding | Use Halo as the display name and the broken ring as the logo. Remote repository and release namespace remain open | Name and logo approved |
| Platform floor | Prioritize supported macOS and Windows versions. Select minimum versions and Linux targets after Electron selection and capture testing | Pending verification |

[Cheating Daddy license listing](https://github.com/sohzm/cheating-daddy) · [Electron distribution](https://www.electronjs.org/docs/latest/tutorial/application-distribution)

## Iteration 01 choices

- Used shared CSS tokens, platform dialog and popover primitives, and React state for the small showcase. Additional state libraries, storage and styling dependencies are deferred until they have a functional use.
- Used the same renderer entry for the main and compact windows. Local UI state remains independent between those windows.
- Proposed Electron 43, React 19.2, Vite 8 and TypeScript 5.9 as dependency starting points. Reproducible versions remain pending a successful installation.

[Electron security](https://www.electronjs.org/docs/latest/tutorial/security) · [Vite shared configuration](https://vite.dev/config/shared-options) · [React version history](https://react.dev/versions)

## Iteration 03 choices

Use explicit provider selection and keep conversations separate by provider. Display a provisional in-progress turn and stream the selected provider’s actual text. Avoid parallel generation until an authorized routing policy and quota budget are available. Refresh model lists on request and retain usage counts only for the current launch.

[Gemini text API](https://ai.google.dev/api/generate-content) · [Groq text chat](https://console.groq.com/docs/text-chat) · [Electron Safe Storage](https://www.electronjs.org/docs/latest/api/safe-storage)
