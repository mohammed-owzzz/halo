# Third-party notices

Halo’s packaged application contains Electron, React, Lucide icons and document readers.

| Component | Notice |
| --- | --- |
| Electron | MIT text and bundled Chromium and runtime third-party notices |
| React, React DOM and Scheduler | MIT text from each installed package |
| Lucide React | ISC notice and attribution carried in the package license file |
| PDF.js | Apache License 2.0 |
| word-extractor | MIT |

The packaging script copies renderer and Electron notices into the application’s `Resources/Third-Party Notices` directory on macOS and `resources/Third-Party Notices` on Windows. Document readers and their dependencies include upstream notices in `app/node_modules` within the resources directory. The build uses TypeScript and Vite as source build tooling. The project’s own license remains pending owner approval.
