# Halo

Halo 0.1.0 release candidate covering Iterations 11 and 12.

## Run locally

Use Node.js 24 LTS and npm.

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

If macOS still reports screen capture as denied after you enable it and relaunch Halo, restart your Mac. Open Halo from Applications and try **Assistant → Capture screenshot** to check access before sending an image.

## Floating assistant and shortcuts

Choose **Floating assistant** in the workspace toolbar. Use the top-right buttons to expand, compact, pin or close the window. The native title bar moves the window and its edge resizes it. Compact and expanded layouts share the same in-memory conversation. The main workspace has its own chat and includes controls to review a screenshot or transcript before sending.

**Keep on top** pins the floating assistant above ordinary windows on macOS and Windows. On macOS, leave Stealth Mode off for fullscreen Spaces. On Windows, use a maximized or borderless fullscreen app for the normal desktop overlay.

The default global shortcuts are **Cmd/Ctrl + Shift + Space** for the floating assistant and **Cmd/Ctrl + Shift + K** for the command palette. Change or turn them off in **Settings → Window and shortcuts**. The settings display whether the operating system accepted each shortcut. Use **Cmd/Ctrl + K** inside the workspace to open the palette and **Cmd/Ctrl + Enter** in a message field to send.

### Quick answers in the floating assistant

- Click the screenshot icon with a connected Gemini model. Halo captures the entire display containing the floating assistant, sends one still image to Gemini, and displays the answer in the floating window.
- Connect a Groq Cloud key for transcription and select any connected reply model. Click the audio icon to start recording your microphone. Click it again to stop, finish transcription, and answer in the floating window.
- The model looks for the clearest question and can ask for clarification when the content is hard to read or hear. Closing, hiding, or minimizing the floating assistant cancels an active capture.

## Presenter Mode

Before sharing, choose **Presenter Mode** in the toolbar or **Start Presenter Mode** in the command palette. Confirm to stop Halo’s capture and active reply, clear the unsaved transcript, and hide the floating assistant. **Minimize Halo** puts the workspace away. In the meeting app, choose the window you want to share.

After sharing, reopen Halo from the Dock on macOS or the taskbar on Windows and choose **End Presenter Mode**. Capture and replies require a new action after you exit.

## Stealth Mode

Open **Settings → Stealth Mode** to apply native capture protection to the workspace and floating assistant. The setting starts off each time Halo launches. Assign an optional global shortcut in **Settings → Window and shortcuts**. Use the floating assistant shortcut to hide its window when needed.

While Stealth Mode is active, the cursor hides after 800 ms of inactivity over the floating assistant. It returns when you move the mouse, leave the window or turn off Stealth Mode.

Windows 10 version 2004 and later can exclude Halo from supported desktop capture paths. Older Windows builds can mask its window. macOS applies window protection for compatible capture paths. ScreenCaptureKit can still capture Halo, so share the intended window or hide the floating assistant. Linux has no capture protection in this build.

Use Halo only where live assistance and capture are permitted. Check your own screen share from the receiving side before relying on capture protection.

To exercise one capture path with synthetic windows, run `npm run build` followed by `npx electron scripts/check-capture.mjs` in a desktop session with screen capture access. This test covers Electron desktop capture. The meeting app matrix is tracked in TEST_REPORT.md.

## Review

- Open **Floating assistant** from the workspace toolbar, then open it again to focus the existing window. Close the preview from its own controls.
- In **Assistant**, use the provider or audio-source picker to check keyboard selection.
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
2. In **Assistant**, choose an audio source and select **Record audio**. Grant microphone access if the OS asks.
3. Speak and watch the transcript update. Select **Stop** to finish the current segment and drain pending work.

Halo sends short audio segments containing audible input to Groq Cloud. It holds the transcript in memory in the Assistant view. Choose **Attach transcript** after stopping to attach transcript excerpts. Leaving Assistant stops recording and clears the unsaved transcript.

**System audio** is available on Windows and macOS 15 or later. Use the packaged Halo app on macOS and confirm the system picker when it opens. Grant Halo access under **System Audio Recording Only** if prompted. On Windows, Halo starts audio loopback after you choose **Record audio**. Halo discards the temporary video track and sends only audio for transcription. The microphone remains available on older macOS releases.

## Ask about a screenshot

1. Choose **Google (Gemini)** and a verified model in **Assistant**.
2. Use **Capture screenshot** to select a window or display, or **Attach image** to choose a local PNG or JPEG.
3. Review the preview, enter a question, and click **Send**. Use **Remove screenshot** to discard the preview.

Halo keeps the screenshot in memory and sends it only with the current message. A later message includes recent chat text, but does not re-upload the screenshot. On macOS, grant screen access in **System Settings → Privacy & Security** if needed. An image rejected by a model remains in the composer so you can retry with a different Gemini model.

## Review reply context

In **Assistant**, open **Review context** to inspect recent turns and draft attachments. You can exclude conversation history or remove attachments. Use **Attach text file** to add a TXT or Markdown document for one question. Once a reply succeeds, Halo removes the attachments from the draft. **New chat** clears the active provider’s in-memory thread.

Halo keeps short text documents intact when they fit the context budget and selects bounded excerpts from longer sources on the device. The selected provider receives the prompt, chosen excerpts and enabled conversation history.

## Answer a transcribed question

After recording in **Assistant**, review the transcript and choose **Answer transcribed question**. Halo sends the latest transcript excerpt to the selected reply provider and displays the answer in the current chat.

## Add knowledge and set answer instructions

- In **Knowledge**, choose **Upload documents** for PDF, DOC or DOCX up to 10 MB, or UTF-8 TXT or Markdown up to 128 KB. Scanned PDFs need searchable text from OCR. To enter text directly, use **Knowledge text** and choose **Add text**.
- Under **Answer instructions**, enter your preferences and choose **Save instructions**. For example, enter “Use my resume when answering about my experience” or “Keep replies short and concise.” Instructions also apply with an empty source list. Clear the field and save to remove them.
- Ask your question in **Assistant**. Halo selects excerpts automatically. Use **Remove** in Knowledge to stop using a saved source in new questions.

Halo extracts text locally and stores it with your instructions in its unencrypted SQLite database. When you ask a question, the selected AI provider can receive saved instructions and document excerpts as context.

See [RELEASE_NOTES.md](../RELEASE_NOTES.md) for the end-to-end test checklist and the release candidate’s verification status.
