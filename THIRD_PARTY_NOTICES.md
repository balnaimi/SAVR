# Third-party notices

SAVR distributes the following components with the Linux AppImage. Their license texts are kept in
the [`licenses/`](licenses/) directory and are also copied into the packaged application resources.

| Component                  | Version       | License                      | Copyright                                 |
| -------------------------- | ------------- | ---------------------------- | ----------------------------------------- |
| Electron                   | 45.8.2        | MIT                          | Electron contributors                     |
| Chromium (inside Electron) | bundled       | BSD-style and other licenses | The Chromium Project                      |
| Node.js (inside Electron)  | 24.x          | MIT                          | Node.js contributors                      |
| React                      | 19.3.1        | MIT                          | Meta Platforms, Inc. and affiliates       |
| React DOM                  | 19.3.1        | MIT                          | Meta Platforms, Inc. and affiliates       |
| Scheduler                  | 0.28.0        | MIT                          | Meta Platforms, Inc. and affiliates       |
| i18next                    | 27.2.16       | MIT                          | i18next contributors                      |
| react-i18next              | 18.0.4        | MIT                          | react-i18next contributors                |
| restic                     | 0.20.0        | BSD-2-Clause                 | Alexander Neumann and restic contributors |
| Inter Variable             | 5.3.2 package | SIL Open Font License 1.1    | The Inter Project Authors                 |
| Noto Sans Arabic Variable  | 5.3.1 package | SIL Open Font License 1.1    | The Noto Project Authors                  |

License files:

- [Electron MIT](licenses/Electron-MIT.txt)
- [React MIT](licenses/React-MIT.txt)
- [React DOM MIT](licenses/React-DOM-MIT.txt)
- [Scheduler MIT](licenses/Scheduler-MIT.txt)
- [i18next MIT](licenses/i18next-MIT.txt)
- [react-i18next MIT](licenses/react-i18next-MIT.txt)
- [restic BSD-2-Clause](licenses/restic-BSD-2-Clause.txt)
- [Inter OFL 1.1](licenses/Inter-OFL-1.1.txt)
- [Noto Sans Arabic OFL 1.1](licenses/Noto-Sans-Arabic-OFL-1.1.txt)

Electron's distribution also places `LICENSE.electron.txt` and `LICENSES.chromium.html` in the
packaged application; those files cover Electron and its embedded Chromium components.

Development-only tools (electron-vite, Vite, TypeScript, ESLint, Prettier, Vitest, Playwright,
electron-builder, Sharp, and their dependencies) are not bundled as runtime components. Their
licenses remain with their respective packages and lockfile entries.

The SAVR application and website code is licensed under GPL-3.0-or-later; see [LICENSE](LICENSE)
and [NOTICE](NOTICE).
