# Test report

## Iteration 00

The workspace was inspected and public documentation was reviewed. There is no application binary or test harness. Runtime behavior remains unverified. Provider names, model entries and pipeline behavior in the feature matrix describe documented expectations.

## Verification to execute after implementation

| Area | Procedure and evidence |
| --- | --- |
| Provider integration | With separate user-authorized test keys, record text stream completion, cancellation, invalid key, unsupported model and rate-limited responses. Verify vision and transcription with synthetic inputs |
| Capture privacy | Use a dedicated test window with synthetic content. Compare local visibility and captured output. Log platform version, app version, capture source, quality and whether content was visible, masked or omitted |
| Full capture matrix | Test Zoom, Chrome Google Meet, Teams, OBS and native screenshots on macOS and Windows. Run high and low capture quality where available. Mark configurations individually |
| Permissions and cleanup | Exercise initial denial, revocation, individual audio source failure, app exit, sleep/resume and unexpected network loss |
| Context and knowledge | Check budget trimming, session isolation, imported prompt injection, multiline transcription, migrations, local search and deletion |
| Accessibility | Keyboard-only navigation, screen reader labels, modal focus containment, reduced motion, readable contrast and visible focus |
| Latency | Record audio end, final transcript, dispatch, first token and rendering timestamps. Report median and tail latency per provider and network profile |
| Install and upgrade | Install on clean native test runners, verify onboarding and credential storage, then upgrade and check data preservation and uninstall behavior |

All capture matrix cells are unverified at this stage.

## Iteration 01

| Check | Result |
| --- | --- |
| Syntax and transpilation | Passed. Local TypeScript transpiled all six source and config modules. Node parsed the generated JavaScript, preload and copy script |
| Desktop lifecycle harness | Passed against a mocked Electron process. Exercised window preferences, permission denial, IPC rejection for unexpected frames, URL, arguments and senders. Repeated open focused a single overlay, close allowed reopening, and closing the workspace closed the overlay |
| npm install | Blocked by `ENOTFOUND registry.npmjs.org` |
| Project type-check and production build | Blocked by missing installed dependencies |
| Visual, assistive technology and keyboard checks | Pending. Local headless Chrome could not start. Automated browser navigation to the local test fixture was denied |
| Native Electron smoke and packaging | Pending. No executable was built |

### Build follow-up

- Passed: `npm run check` and `npm run build` with the installed project dependencies.
- Passed: repeat of the mocked Electron lifecycle and IPC checks.
- Blocked: `npm start` could not fetch the macOS ARM64 Electron binary. The app window did not open in this environment.

## Iteration 02

- Passed the full production build and type-check.
- Rendered the six new route views with React and checked expected control labels and preview disclosures.
- Native interaction, layout and visual regression testing remain unverified in this execution environment.

## Iteration 03

- Passed the production build and all seven mocked provider protocol tests. These cover model discovery, streaming across fragmented UTF-8 events, usage, cancellation, interrupted replies and sanitized rate limits.
- Passed a mocked desktop service check for request validation, encrypted persistence, memory-only fallback, usage and key removal.
- Native launch exited with SIGABRT in this session. No live provider calls or OS keychain writes were verified.

### Verified model filtering

- Production build and ten mocked provider tests passed. Added checks for mixed model availability on Gemini, Groq verification ordering and request limits, and rejected keys.
- A mocked desktop service check verified that a model returning a chat-endpoint 404 is removed before another request can be sent to it. Provider calls using a real key were not run for these checks.

### OpenAI and Claude providers

- Passed the production build and all 14 mocked provider tests. New fixtures cover OpenAI Responses and Claude Messages requests, model access filtering, Anthropic model pagination, stream parsing and usage accounting.
- OpenAI and Claude calls using real credentials were not run. The model picker verifies access with the key configured in Halo.

## Iteration 04

- Passed the production build and all 17 automated tests. The new audio tests cover matching capture authorization, size and format checks, one in-flight upload, abort on teardown, and the Groq multipart request.
- Live microphone access, live Groq transcription and Windows loopback were not verified with physical devices.

## Iteration 05

- Passed the production build and all 21 automated tests. New tests cover exact source selection, one-shot grants, expiry and cancellation, Gemini image routing and rejecting screenshot uploads to other providers.
- Native screen prompts, image capture and live Gemini screenshot replies were not verified on a device in this session.

### Screenshot permission follow-up

- Passed the production build and all 21 automated tests after moving source preparation ahead of the capture click and matching frames by Electron frame ID. The test also covers reselection before consuming the grant.
- Actual macOS permission behavior still needs confirmation on the affected Mac.

### Desktop packages and permission recovery

- Passed the production build and all 23 automated tests. Checked platform permission routes and screen source labels.
- Built the macOS ARM64 portable ZIP and verified the bundle signature and archive integrity. Native permission redirects remain device tests.
- Windows x64 and Intel Mac builds are configured in the manual workflow. Those targets were not executed in this session.

## Iteration 06

- Passed the production build and all 26 automated tests, including history budgeting, relevance, deduplication and separating untrusted reference text from provider instructions.
- Native desktop interactions and a live provider’s adherence to instructions were not verified in this session.

### Short document context follow-up

- Reproduced the original car fixture losing prices and range because the selector chose five isolated sentences. Fixed short-document handling and verified that the exact car fixture reaches the context payload intact.
- Passed the production build and all 28 automated tests. A live model reply was not repeated in this session.

## Iteration 07

- Passed the production build and all 31 automated tests. New tests cover the six mode prompts, the custom preference budget, provider request scoping and keeping user-authored preferences separate from application instructions.
- Native UI and live provider replies were not verified in this session.

## Iteration 08

- Passed the production build and all 33 automated tests. New tests cover persisted desktop settings, application and OS shortcut conflict fixtures, and retaining the previous shortcut on registration failure.
- Live global shortcut registration, focus behavior and streaming in the floating window were not verified on the target OS.

## Iteration 08A

- The production build and all 34 automated tests passed. The Presenter Mode test checks that the pause is active before teardown starts and that repeated activation is idempotent.
- Pending on macOS and Windows: activate while recording, streaming a reply or selecting a screen source. Check that activity stops, the floating window hides, and shortcuts leave Halo paused and minimized. Restore the workspace, end Presenter Mode, and start a new capture or reply explicitly.

### Stealth Mode follow-up

- The production build and all 36 automated tests passed. The tests cover platform levels, existing and newly created windows, duplicate calls, native failures and retry, shortcut conflicts, and shortcut settings from earlier builds.
- The synthetic capture check could not launch because Electron exited with SIGABRT in this execution environment.
- The following cases await verification on actual macOS and Windows desktops. Record the OS version, client version, capture source and whether Halo is visible at each quality setting.

| Capture path | macOS | Windows |
| --- | --- | --- |
| Electron synthetic check | Blocked in this environment | Pending |
| Google Meet in Chrome | User reported successful capture exclusion in one Meet setup. OS and browser versions were not provided | Pending |
| Zoom | Pending | Pending |
| Teams | Pending | Pending |
| OBS | Pending | Pending |
| Native screenshot tool | Pending | Pending |

### Floating assistant cursor

- Production build and all 36 automated tests passed after the cursor update. The native app launch exited with SIGABRT in this execution environment.
- Native visual check pending. Enable Stealth Mode and move the pointer into the floating assistant's content. Verify it hides after 800 ms of inactivity and returns on movement, when it leaves that area or when Stealth Mode is disabled. Repeat in compact and expanded views.

## Iteration 09

- The production build and all 40 automated tests passed. The four database tests also passed under Electron’s bundled Node runtime.
- Database tests cover fresh initialization, reopening, title and body search, filters, edits, indexed deletion, clear, voice-profile replacement, ranked reference retrieval and a future schema version.
- Native launch exited with SIGABRT in the execution environment. Native file pickers and visual interactions await device verification.

## Iteration 11

- The production build and all 40 automated tests passed. Static rendering checked Home, Assistant, Sessions, History, Knowledge, Settings, Get started and the floating assistant.
- Renderer assets were approximately 300 kB JavaScript and 17 kB CSS before compression. These figures are size measurements, not launch or runtime latency.
- Real interaction testing was blocked. Electron and headless Chrome aborted at launch in this environment, and the sandbox denied the preview server’s loopback listener. Keyboard navigation, screen readers, live capture and provider latency still await device tests.

## Iteration 12

- A clean dependency install was completed in a separate directory from cached packages and the matching cached Electron binary. The production build and all 40 tests passed in that installation.
- Apple Silicon portable packaging passed strict signature verification, ZIP integrity and SHA-256 verification. Native first launch remains open.
- macOS disk image creation failed locally with `Device not configured`. The macOS installer paths and Windows x64 setup remain configured in the manual workflow and await target-runner verification.
- The registry-wide advisory scan remains open. No public release was made.

## Floating quick answers and provider switching

- The build and all 43 automated tests passed. Focused checks cover isolated one-shot screen grants, rejecting cross-window microphone access, cancellation on hide or minimize, and the quick prompts for screenshots and noisy transcripts.

## macOS and Windows parity

- The automated suite exercises both platform branches for pinning, single-display screenshots, capture cancellation, microphone permissions, and system audio authorization.
- Native checks pending. On Windows and macOS 15 or later, select **System audio**, play a known speech sample, and confirm the transcript contains it without microphone input. On macOS, confirm the native picker and repeat after cancelling it and denying audio permission. On older macOS, verify that **Microphone** remains available.
- On both desktops, verify the pinned Assistant over a maximized browser, one-click Gemini capture on a secondary display, and cursor hiding after 800 ms of inactivity inside the floating Assistant when Stealth Mode is enabled.
- The Electron launcher exited with `SIGABRT` in this environment. Native provider switching, screen selection, microphone recording and live answer quality still need a device check.
