# halo: desktop ai companion

**a desktop assistant that answers questions from text, screenshots, and recordings.**

halo brings chat, a floating assistant, and a local knowledge library into one app. connect your own provider key, add documents or notes, and set instructions for how halo should answer.

---

## tech stack

- **desktop:** electron and typescript
- **frontend:** react, vite, and custom css
- **local storage:** sqlite for knowledge and answer instructions
- **ai providers:** openai, anthropic, google gemini, and groq cloud
- **packaging:** github actions for macos and windows

---

## key features

- **assistant:** stream and stop replies, switch verified models, and review the conversation and references going into a request.
- **audio transcription:** record the microphone or system audio in assistant and transcribe through groq cloud. attach the transcript or answer its question in the same chat. system audio is available on windows and macos 15 or later.
- **screen context:** review a screen, window, or image before sending it from the main workspace. in the floating assistant, click the screenshot icon to send the entire display to gemini and get an answer.
- **knowledge:** upload pdf, doc, docx, txt, and markdown or add typed text. halo uses relevant excerpts when answering and follows your saved instructions, even without documents.
- **floating assistant:** switch between compact and expanded views, keep the window on top, and configure global shortcuts. use the command palette to jump between workspace actions.
- **presenter mode:** pause capture and active replies, hide the floating assistant, and minimize halo before sharing.

### stealth mode

turn on **settings → stealth mode** to apply native capture protection to halo’s windows. it starts off each time halo launches. assign an optional shortcut under **settings → window and shortcuts**. while the mode is on, the pointer hides after 800 ms of inactivity inside the floating assistant and returns on movement.

| platform | capture behavior |
| --- | --- |
| windows 10 version 2004 and later | halo windows can be excluded from supported desktop capture paths |
| macos | capture protection works with compatible capture paths. screencapturekit can still show halo |
| linux | native capture protection is unavailable in this build |

check your share from the receiving side before relying on capture protection. use capture and assistance only where permitted.

---

## screenshots

| home | assistant |
| --- | --- |
| ![halo home](screenshots/halo-home.png) | ![halo assistant](screenshots/halo-assistant.png) |
| **knowledge** | **settings** |
| ![halo knowledge](screenshots/halo-knowledge.png) | ![halo settings](screenshots/halo-settings.png) |

these screenshots show halo’s renderer with sample data. run **renderer screenshots** in github actions to regenerate them.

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
