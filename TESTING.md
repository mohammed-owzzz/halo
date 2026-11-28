# Halo Iteration 10 security and reliability

## Changes

- The Vite development server binds to the IPv4 loopback interface by default.
- `npm test` builds the application and runs the existing regression suite.
- The review covers the current Electron entry points under `src/desktop`. They sit outside this iteration’s supplied file manifest, so this pass leaves them intact.

## Threat model and review

| Boundary | Observed controls | Remaining work |
| --- | --- | --- |
| Renderer and navigation | Bundled local entry point, sandbox and context isolation enabled, Node integration disabled, restrictive CSP, denied popup creation, denied navigation and webview attachment | Review migration from `file://` to a narrowly registered application protocol. Validate native behavior in a packaged build |
| IPC and privileged actions | Main process checks the window identity, exact URL, top-level frame and number of arguments. Many payloads also have type and size limits | Expand repeatable integration tests for workspace and floating assistant roles and validate native lifecycle behavior |
| Provider keys and transport | Keys stay in the main process. Safe Storage is used when available. The Linux `basic_text` backend is rejected. API hosts are fixed and HTTP redirects are blocked | Verify keychain and DPAPI behavior on signed packages, including repeated launch and key removal. Plan the async Safe Storage migration |
| Capture and permissions | Main process requires explicit capture authorization and applies Presenter Mode guards. Audio and screenshots have bounded buffers and time limits | Exercise permission revocation, suspended sessions and devices disappearing on real macOS and Windows desktops |
| Local storage and exports | Versioned SQLite, parameterized searches, bounded UTF-8 import and explicit save, export and delete flows. Exports are staged before replacement | Saved content is readable as local data. File permissions do not address access by other software using the same account. Review encrypted storage and configurable retention |
| Untrusted context | Imported contents are sent as reference data. The model does not receive execution capabilities | Review outputs for unintended content disclosure before sharing them. No live-provider security testing was attempted |
| Dependency and release integrity | Lockfile specifies the resolved packages. Compared locked Vite 8.4.0 against the two advisory ranges linked below | Registry-wide advisory scan, packaged native tests and signing or notarization evidence remain open |

## Verification

| Check | Result |
| --- | --- |
| Production build and automated test suite | 40 passed |
| Simulated Electron integration | Untrusted subframe denied by all 37 registered IPC handlers. Oversized save, invalid search scope and malformed reply rejected. Media without a grant and combined microphone and camera permission denied. Simulated screen failure returned a permission recovery result on macOS. Presenter Mode rejected display requests |
| Vite advisory spot check | Locked version 8.4.0 is outside the affected ranges in GHSA-p4f5-76q4-ffq7 and GHSA-qppr-rxr4-jjq2 |
| npm registry advisory scan | Blocked. The process could not resolve registry.npmjs.org. No clean-audit result |
| Native launch | Blocked by Electron SIGABRT in this environment. macOS and Windows native verification remains open |

## Native verification required

Run the following on macOS and Windows using accounts and provider keys intended for testing.

1. Start Halo, deny microphone or screen access, and verify that the app reports the denial without sending data. Grant access and verify that capture still needs an explicit action.
2. Stop capture, close or reload the window, or disconnect the device during capture. Confirm that recording stops and no later uploads occur.
3. Connect, restart and remove a test provider key. Check the status against the OS credential backend and confirm that exported records omit credentials.
4. Exercise an expired key, quota limit, provider timeout and interrupted request. Verify error messages contain no keys or raw provider payloads.
5. Verify an oversized or invalid UTF-8 import fails. Confirm export cancellation leaves the prior file intact. Delete a synthetic record and confirm search cannot find it after restart. Independently exported copies remain.
6. Run the registry advisory scan with network access and evaluate the results against the lockfile before release.

[Electron security checklist](https://www.electronjs.org/docs/latest/tutorial/security) · [Electron Safe Storage](https://www.electronjs.org/docs/latest/api/safe-storage) · [Vite GHSA-p4f5-76q4-ffq7](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7) · [Vite GHSA-qppr-rxr4-jjq2](https://github.com/vitejs/vite/security/advisories/GHSA-qppr-rxr4-jjq2)
