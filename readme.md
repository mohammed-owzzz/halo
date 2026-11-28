# halo: desktop ai companion

**a desktop workspace for ai chat, session transcription, and searchable local knowledge.**

halo brings provider-backed chat, a floating assistant, and local reference material into one app. connect your own provider key, choose what to share with it, and save the conversations or transcripts you want to keep.

---

## tech stack

- **desktop:** electron and typescript
- **frontend:** react, vite, and custom css
- **local storage:** sqlite for saved history and knowledge
- **ai providers:** openai, anthropic, google gemini, and groq cloud
- **packaging:** github actions for macos and windows

---

## key features

- **assistant:** stream replies, switch providers, and review context before sending.
- **sessions:** start and stop transcription from the app, then save or export the transcript.
- **knowledge:** import txt and markdown files, search saved records, and attach relevant excerpts.
- **floating assistant:** use a compact or expanded window and configurable keyboard shortcuts.
- **local history:** save chat and transcripts on the device, search by title or text, and export or delete records.
- **presenter mode:** pause capture and active replies before sharing a screen.

---

## screenshots

capture the home, assistant, sessions, and knowledge views from the desktop app using sample content and no personal data. keep the png files in `screenshots/`.

---

## local development setup

use node.js 24 and npm.

```sh
git clone https://github.com/mohammed-owzzz/halo.git
cd halo
npm ci
npm run desktop
```

open **settings → ai providers**, select a provider, then paste its key and choose **connect**. pick a verified model in **assistant**.

| command | purpose |
| --- | --- |
| `npm run desktop` | build and launch the desktop app |
| `npm run dev` | open the renderer preview at <http://127.0.0.1:5173> |
| `npm test` | build and run the automated tests |
| `npm run package:desktop` | build a portable zip on the current macos or windows target |

the browser preview is for layout review. provider connections, os permissions, local storage, and capture require the desktop app.

---

## permissions and local data

- halo starts capture only after you request it. grant microphone or screen permission through the operating system when prompted.
- provider keys use operating-system-backed storage when available. otherwise they stay in memory for the current launch.
- saved records use local sqlite storage. prompts and selected context go to the provider you choose. transcription sends captured audio to groq cloud.
- capture privacy depends on the operating system and capture path. use capture and assistance only where permitted.

---

## architecture at a glance

```text
src/desktop/       electron main process, preload, providers, capture, sqlite
src/renderer/      workspace, floating assistant, and shared ui controls
tests/             provider, storage, capture, permissions, and context tests
scripts/           desktop packaging and capture checks
.github/workflows/ manual desktop build and artifact workflow
```

see the [desktop guide](docs/desktop-guide.md) for provider setup, shortcuts, capture, and local storage. see [architecture](ARCHITECTURE.md), [security review](TESTING.md), [test results](TEST_REPORT.md), and [release notes](RELEASE_NOTES.md) for setup details and the device test checklist.

---

## release and licensing

halo 0.1.0 is a release candidate. the macos portable package uses an ad hoc signature. notarization, windows signing, and native installer verification are pending.

the project license is pending. see [third-party notices](THIRD_PARTY_NOTICES.md) for bundled components.
