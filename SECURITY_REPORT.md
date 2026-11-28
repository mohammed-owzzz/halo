# Security and privacy design review

The following controls are planned. Runtime assurance begins when the first executable and test harness are available.

| Risk | Control and release check |
| --- | --- |
| Renderer compromise | Sandboxed, context-isolated renderer with Node disabled, restrictive CSP, no arbitrary navigation, no new windows and a narrow preload contract. Reject IPC from unexpected frames and origins |
| Credential exposure | OS-backed encryption, session-only fallback without an available secure backend, allowlisted endpoints and redacted request errors. Keep credentials outside exports and logs |
| Accidental recording or transfer | Default capture off, explicit source approval, visible active state, stop control and a provider disclosure before upload. Test cleanup when the window closes or permission changes |
| Excessive retention | Bound buffers; discard unsaved media; configurable local retention, deletion and export. Identify what may remain in OS backups or provider systems |
| Prompt injection | Treat document, screen and transcript input as untrusted data. Isolate it from instruction channels and grant no capability through model output |
| Unsafe imports | File selection scoped to user action, size and type validation, parse time and memory limits, no execution of imported scripts or document macros |
| Misleading capture state | Show capability separately from the last actual test outcome. Use scoped capture language in UI, README and release notes |
| Untrusted artifact or dependency | Pin audited dependencies and GitHub Actions, check advisories and license notices, test shipped installers, isolate signing secrets, and publish only after approval |

[Electron security checklist](https://www.electronjs.org/docs/latest/tutorial/security) · [Electron Safe Storage](https://www.electronjs.org/docs/latest/api/safe-storage)

## Iteration 01 implementation

Window security preferences are explicit. The renderer denies permissions and external navigation, and the preload exposes only named open and close calls. The main process checks the originating window, frame, URL and argument count. Mock IPC and window tests passed. Native Electron behavior and dependency security still require verification.
