# Halo

Halo 0.1.0 release candidate covering Iterations 11 and 12.

## Run locally

Use a supported Node.js LTS release compatible with Vite 8 and npm. Node.js 22.12+ or 24 LTS is recommended.

```sh
npm ci
npm run desktop
```

The desktop command type-checks the source, builds the local React renderer and desktop process, then launches Electron. Run `npm run dev` to review the renderer in a browser. The browser preview opens the compact assistant controls in a dialog.

## Portable desktop packages

Run `npm ci` and `npm run package:desktop` on the target platform. The command writes a ZIP under `releases/`. On macOS, extract the ZIP and open Halo.app. On Windows, extract the complete Halo folder and open Halo.exe. Use the runner native to the architecture you intend to package.

Use Node.js 24 for `npm test`. The manual **Desktop packages** workflow targets Apple Silicon, Intel Mac and Windows x64, runs the dependency audit and the test suite, and produces portable ZIPs with SHA-256 checksums. After building, `node scripts/package-desktop.mjs --installer` also requests a macOS disk image or the Windows x64 setup executable. Windows setup requires Inno Setup 6. The macOS development package is ad hoc signed and has no notarization ticket. The Windows package is unsigned.

## Capture permissions

Halo requests microphone access when you start recording. When a capture permission is denied, Halo opens the relevant OS Settings page where available. You can also use **Settings → Privacy and access** to open either permission page. On macOS, enable Halo under the requested permission and restart the app if macOS asks. On Windows, review microphone access for desktop apps or the privacy capture settings where available.

## Floating assistant and shortcuts

Choose **Floating assistant** in the workspace toolbar. Use the top-right buttons to expand, compact, pin or close the window. The native title bar moves the window and its edge resizes it. Compact and expanded layouts share the same in-memory conversation. The main workspace has its own chat and handles screen and audio capture.

The default global shortcuts are **Cmd/Ctrl + Shift + Space** for the floating assistant and **Cmd/Ctrl + Shift + K** for the command palette. Change or turn them off in **Settings → Window and shortcuts**. The settings display whether the operating system accepted each shortcut. Use **Cmd/Ctrl + K** inside the workspace to open the palette and **Cmd/Ctrl + Enter** in a message field to send.

## Presenter Mode

Before sharing, choose **Presenter Mode** in the toolbar or **Start Presenter Mode** in the command palette. Confirm to stop Halo’s capture and active reply, clear the in-memory Sessions transcript, and hide the floating assistant. **Minimize Halo** puts the workspace away. In the meeting app, choose the window you want to share.

After sharing, reopen Halo from the Dock on macOS or the taskbar on Windows and choose **End Presenter Mode**. Capture and replies require a new action after you exit.

## Stealth Mode

Open **Settings → Stealth Mode** to apply native capture protection to the workspace and floating assistant. The setting starts off each time Halo launches. Assign an optional global shortcut in **Settings → Window and shortcuts**. Use the floating assistant shortcut to hide its window when needed.

While Stealth Mode is active, the cursor hides after 800 ms of inactivity over the floating assistant. It returns when you move the mouse, leave the window or turn off Stealth Mode.

Windows 10 version 2004 and later can exclude Halo from supported desktop capture paths. Older Windows builds can mask its window. macOS applies window protection for compatible capture paths. ScreenCaptureKit can still capture Halo, so share the intended window or hide the floating assistant. Linux has no capture protection in this build.

Use Halo only where live assistance and capture are permitted. Check your own screen share from the receiving side before relying on capture protection.

To exercise one capture path with synthetic windows, run `npm run build` followed by `npx electron scripts/check-capture.mjs` in a desktop session with screen capture access. This test covers Electron desktop capture. The meeting app matrix is tracked in TEST_REPORT.md.

## Review

- Open **Floating assistant** from the workspace toolbar, then open it again to focus the existing window. Close the preview from its own controls.
- In **Components**, select a session mode with the mouse or keyboard. Use the arrow keys, Home, End and typeahead to navigate. Enter selects and Escape dismisses the list.
- Try the switch, apply the preview with a blank session name and close the error dialog. Enter an example name and apply it again. Reset the controls and cancel the confirmation to preserve them. Confirm the reset to restore the defaults.
- Resize the window or enable reduced motion at the OS level to review the responsive layout and shared motion settings.

## Connect an AI provider

1. In the desktop app, open **Settings** and pick OpenAI (ChatGPT), Anthropic (Claude), Google (Gemini) or Groq Cloud.
2. Enter your API key and choose **Connect**. Halo checks up to five text models by sending short test prompts and lists only those that successfully complete a streamed text reply.
3. Open **Assistant**, select a model, and send a message. Use **Stop** to cancel an active request.
4. After reopening the app, use **Refresh models** in Settings to verify models for a saved key. These checks use your provider quota.

Halo stores keys through the operating system's encryption when available. Otherwise, the key is held for the current app session. Requests send your prompt and recent turns to the provider shown in Assistant. Usage figures reflect this launch and the totals reported by the provider. Availability and rate limits depend on your provider account.

## Record a session

1. Connect a **Groq Cloud** key in **Settings**.
2. In **Sessions**, choose an audio source and select **Record audio**. Grant microphone access if the OS asks.
3. Speak and watch the transcript update. Select **Stop** to finish the current segment and drain pending work.

Halo sends short audio segments containing audible input to Groq Cloud. It holds the transcript in memory in the Sessions view. Choose **Use in Assistant** after stopping to attach transcript excerpts. Leaving Sessions cancels pending uploads and clears the session view. System audio is exposed on Windows through Electron loopback. Microphone is the source available on macOS and Linux in this iteration.

## Ask about a screenshot

1. Choose **Google (Gemini)** and a verified model in **Assistant**.
2. Use **Capture screenshot** to select a window or display, or **Attach image** to choose a local PNG or JPEG.
3. Review the preview, enter a question, and click **Send**. Use **Remove screenshot** to discard the preview.

Halo keeps the screenshot in memory and sends it only with the current message. A later message includes recent chat text, but does not re-upload the screenshot. On macOS, grant screen access in **System Settings → Privacy & Security** if needed. An image rejected by a model remains in the composer so you can retry with a different Gemini model.

## Review reply context

In **Assistant**, open **Review context** to inspect the recent turns and reference excerpts that will be sent with your prompt. You can exclude conversation history, remove reference sources, or choose a summary or action checklist. Use **Attach text file** to add a TXT or Markdown document. Once a reply succeeds, Halo removes the attachments from the draft. **New conversation** clears the active provider’s in-memory thread.

Halo keeps short text documents intact when they fit the context budget and selects bounded excerpts from longer sources on the device. The selected provider receives the prompt, chosen excerpts and enabled conversation history. Session modes are available in Assistant and Sessions. Persistent knowledge is a later milestone.

## Session modes and notes

Choose General assistant, Meeting, Interview mode, Study, Presentation or Custom in **Assistant** or **Sessions**. Each provider and mode has a separate in-memory chat. **Custom mode settings** accepts a name, instructions, a preferred provider, reply format and length, and a chat-history preference.

After recording, choose **Prepare notes** to open a separate conversation with the transcript attached and a mode-specific prompt ready to review. Meeting notes request decisions and action items when supported by the excerpts. Choose **Send** yourself to share the selected context with the configured provider. **Return to mode chat** leaves the session conversation.

History and Knowledge still use sample data. Persistent history is a later milestone.

Run the provider tests after building with `node --test tests/*.test.mjs`.

See [PROJECT.md](PROJECT.md) for scope, [TEST_REPORT.md](TEST_REPORT.md) for the checks actually executed and [PROGRESS.md](PROGRESS.md) for remaining work.

## Save and reuse local records

- In Assistant, choose **Save chat** after a reply. In Sessions, stop recording and choose **Save transcript**. Saved records appear in **History**.
- In **Knowledge**, create a document, instruction, project, prepared story or voice profile. **Import text** accepts UTF-8 TXT or Markdown up to 128 KB. Use **Save writing example** in Assistant to edit a generated answer and save your preferred wording for later retrieval.
- In Assistant, draft a prompt and choose **Find saved context** to retrieve the voice profile and matching references, including writing examples. Review and remove excerpts before sending. **Use in Assistant** attaches an individual saved record.
- Search by title or text and filter by record type. Export an individual record as TXT or Markdown or export a whole collection as JSON. Confirm deletion of an individual record or clear either collection. This does not delete separate exports, active copies in memory, operating system backups or provider-side data.

Saved records are stored in a local SQLite database in Halo’s app data directory. The database is not encrypted by Halo. Halo saves only when requested and sends excerpts only when you submit a prompt with those excerpts attached.

See [RELEASE_NOTES.md](RELEASE_NOTES.md) for the end-to-end test checklist and the release candidate’s verification status.
