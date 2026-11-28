# Halo 0.1.0 release candidate

This candidate covers Iterations 11 and 12. It is prepared for testing and has no public release.

## What to test

1. Open Halo on a fresh profile. Use **Get started**, connect a provider in Settings, and send one message. Check cancellation, errors and retry.
2. Open the floating assistant, switch between compact and expanded views, and check the shortcuts. Use the command palette and dialogs with only the keyboard. Confirm focus returns to the initiating control when a dialog closes.
3. Resize the workspace and test long Knowledge titles. Check reduced motion and visible keyboard focus.
4. Test microphone permission denial and recovery. Verify capture stays off until requested and stops on exit. Use screen context only in authorized sessions.
5. Save a conversation or transcript and restart Halo. Check search, individual and collection export, and confirmed deletion. Import a UTF-8 text or Markdown fixture and review excerpts before sending.
6. Test Presenter Mode and ordinary capture privacy using a share you control. Confirm behaviors from the receiving side.

## Artifacts

- The Apple Silicon portable ZIP was built locally, validated with `codesign --verify --deep --strict`, checked for archive integrity, and matched its SHA-256 file. The signature is ad hoc and the bundle has no notarization ticket.
- The manual GitHub Actions workflow targets Apple Silicon, Intel Mac and Windows x64. It runs the test suite and dependency audit before generating portable ZIPs, macOS disk images and the Windows setup executable. The Windows installer definition uses a per-user install. Those CI jobs and native installers still need a run on their target platforms.
- The project license remains pending owner approval. Third-party notices are included in the portable package. Public distribution also requires signing, native verification and a completed dependency audit.

See TESTING.md and TEST_REPORT.md for the available checks and device-test coverage.
