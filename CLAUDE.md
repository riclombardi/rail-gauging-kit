# Rail Gauging Kit

Desktop application to calculate railway gauges according to the EN 15273 standard. It has two calculation environments of the kinematic method, rolling stock and infrastructure, and in the future it will have other methods (absolute gauging, comparative gauging). It also has editable libraries of reference contours with their rules, of track parameters and of overhead contact lines, and a settings section. Contours are calculated and drawn interactively, with hover, overlay and switching between the horizontal plane and the running table, and are exported to DXF or to the clipboard for AutoCAD.

The architecture and the decisions are in `SPEC.md`. Read it before proposing structural changes.

License: AGPL-3.0. The repository is public, with its whole history.

## Status

The architecture is decided: Tauri 2 (the reason is in `SPEC.md`, section 13). Test version of the application: a sections menu on the left, with the editor of track parameter collections (on top of the core in `src/core/trackParameters/`), the editor of gauge collections with their drawing and their associated rules (`src/core/gauges/`: basic data, k_h tables, lateral projections and vertical projections; and the pantograph gauges, without points, that the upper parts refer to), the editor of collections of overhead contact lines (`src/core/overhead/`), the skeleton of the infrastructure environment, the installation gauge (`src/core/infrastructure/`: projects with sections, reference gauges and drawing, and the first calculations, the horizontal and vertical projections with the track gauge widening, the random phenomena of `src/core/randomPhenomena/` and the quasi-static effects of `src/core/quasiStaticEffects/`, with their combination in the limit method, and the mechanical and electrical pantograph gauge) and the settings, which for the moment have the language, the colour theme, the mode, the updates (`src/web/updates/`) and the default options of new projects, and the about section (`src/web/about/`), whose menu entry shows the version. Still missing are the rest of the installation gauge formulas, the rolling stock environment and the rest of the options.

## Deployment constraints

- It must work on a computer without administrator rights.
- It is installed per user in `%LOCALAPPDATA%`, with the Tauri NSIS installer. The installation folder is the only one the application uses: it also holds the default files (`DefaultData/`), the options and the collections of the person (`UserData/`) and the files of the window (`EBWebView/`); see `SPEC.md`, section 10. Projects are saved wherever the user wants, including OneDrive.
- Own window with WebView2, the Edge engine that comes with Windows. No browser or local server.
- No calls to the internet except the update check. No dependency is loaded from a CDN.
- Any third-party executable that is distributed is built from its source code at a pinned version, or downloaded from its official origin verifying its checksum. No binary is stored in the repository; icons are generated from an SVG.
- The installer and the executable are not signed yet: SmartScreen warns on the first installation (see `SPEC.md`, section 10).

## Architecture

```
src/core/         EN 15273 calculation: pure functions, no DOM, disk or network
src/export/       DXF, clipboard text and report: pure functions
src/web/          interface: sections, forms, SVG drawing, translations
src/platform/     access of the interface to the desktop side (Tauri commands)
src-tauri/        desktop side in Rust: dialogs, files, settings, single instance, updates
DefaultData/      default files (collections of gauges, of track parameters and of overhead contact lines, and starting options), installed next to the program, not embedded in it; the gauge tests use their fixed copy in tests/data/
tests/
```

`src/` and `src-tauri/` is the usual Tauri structure: the TypeScript of the window on one side and the Rust program (with its `Cargo.toml`) on the other. The interface is in TypeScript without a framework, with a small `el()` to create elements, as in alineaciones-planta. Vite builds it into `dist/`, which Tauri embeds. Node.js and npm are only used for development; they are not distributed.

- The window runs `core` on every change and draws instantly. It also runs `export` and passes the already generated text to the desktop side, which only writes it to disk.
- The Rust part is a thin layer: it contains no calculation logic.
- The calculation environments are independent of each other. Nothing should assume that only the kinematic method exists.

## Project rules

1. All the calculation logic lives in `src/core` as pure functions.
2. Dialogs, disk and network are only used in `src-tauri` and, from the interface, through `src/platform`, behind interfaces that can be replaced by doubles in the tests.
3. Normative values are never written in the code: reference contours, rules and track parameters come from the libraries.
4. A work file copies the library data and other files it uses, with their name, instead of linking to them, and calculates with that copy, so that it can be calculated again in the same way even if the library changes. The gauges are the exception: only their name is stored, because they hardly ever change.
5. Calculations use double precision without intermediate rounding. Rounding is for presentation only.
6. Every procedure of `core` has tests with Vitest against solved cases. The expected value of a calculation test comes from the standard or from a solved example, never from the code itself.
7. A change of behaviour is reflected in `SPEC.md` and in a new test in the same commit.
8. Work files and libraries only store user data, never calculated results, with `schema_version`. They are validated on loading, and an invalid file never replaces the current state.
9. Writes are atomic (temporary file and rename) and retry if OneDrive or the antivirus lock the file for a moment.
10. A function does one thing. If a rule depends on a type, it is solved with one function per type and not with a long chain of conditions.
11. When a feature is removed or replaced, everything left unused is deleted, including its texts in `SPEC.md` and in this file.
12. **Clean code before backward compatibility**, while nobody but the maintainer uses the application: there is no code for earlier versions (moving folders, reading or converting old options or formats). When a file format changes, its number is raised in `src/core/schemaVersions.json` and files with the previous one are no longer read: the application says so, also before updating (`SPEC.md`, section 6, «Format of the files»). The user is told what is left behind and has to be deleted by hand.
13. **Everything is in English except what the user reads.** Identifiers (variables, functions, types, files, CSS classes, i18n keys, JSON keys and enumerated values of the file formats), comments, tests, commit messages, `SPEC.md` and this file are in English, so that contributors from anywhere can follow the code. Names follow the vocabulary of EN 15273 in English (see «Vocabulary»).

## Vocabulary

The same English word is used for the same concept in the code, the tests, the file formats, the documents and the interface:

| Concept | Name |
| --- | --- |
| gauge (reference contour), upper parts, lower parts | `gauge`, `upper_parts`, `lower_parts` |
| basic data, k_h table, bracket (range of a table), limit | `data`, `kh`, `bracket`, `limit` |
| pantograph gauges of a collection, that of an upper-parts gauge | `pantographs`, `pantograph` |
| lateral / vertical projection (saliente) | `projections`, `vertical_projections` |
| track gauge widening (sobreancho de vía), not to be confused with a widening of the gauge | `track_gauge_widening` |
| cant, cant deficiency, cant excess | `cant`, `cant_deficiency`, `cant_excess` |
| overhead contact line (catenaria), uplift of the contact wire at midspan (centro de vano) / support (apoyo) | `overhead`, `fs`, `midspan`, `support` |
| pantograph head (mesilla) with its width, electrical clearance M_elec (gálibo eléctrico), electrification system | `pantograph_heads`, `electrical_clearances`, `system` |
| height of the contact wire (h_f), point of analysis, insulated horns (trocadores aislados) and their width c_w | `contact_wire_height`, `overhead_position`, `insulated_horns`, `insulated_horn_width` |
| random phenomena, quasi-static effects | `random_phenomena` (`randomPhenomena`), `quasi_static_effects` |
| installation gauge (gálibo de implantación) | `installation` |
| track parameters, group, collection | `track_parameters`, `group`, `collection` |
| section, project, method (`nominal`, `limit`, `verification`) | `section`, `project`, `method` |
| inside / outside of the curve | `inside`, `outside` |
| elevation (the height h_CR a rule is evaluated at) | `elevation` |

The symbols of the standard (`L`, `D0`, `I0`, `hc0`, `s0`, `kh`, `hCR`, `Rmin`, `T_voie`, `T_osc`...) keep their names.

## Data

No data of real projects or clients is uploaded, because the history is public.

## Language

- The interface and the texts for the user are in English (the starting language) and Spanish, in translation files (`src/web/i18n/es.json`, `en.json`), never written directly in the code. Every new text goes in all the languages: `tests/translations.test.ts` fails if a language lacks a key.
- The desktop side returns error codes, which the interface translates.
- Numbers are presented with the decimal separator of the language (`format.decimalSeparator`: comma in Spanish, point in English) and are read with either.
- Technical terms follow the official terminology of EN 15273 in each language: in Spanish, that of the UNE-EN version.
- Code, comments, tests and documentation are in English (rule 13).

## Working instructions

Agreed with the maintainer. «The user» is the person of the session.

### Way of working

- Answer the maintainer in Spanish.
- Before a new calculation or a change of architecture, summarise the approach and the doubts, and wait for the user's go-ahead.
- If the approval is conditional («if you think it is the usual pattern, go ahead»), decide and continue without asking again.
- When a visual change admits several solutions, show alternatives before implementing it.
- When the user asks for an opinion, give a clear recommendation based on the usual patterns, with its reason.
- When the user asks whether something is possible, answer according to what is technically possible, even if this file says otherwise. If the user changes their mind, update the written rule.
- Do what is asked without adding anything else. If the same change fits somewhere else, mention it.
- When fixing a defect, first ask the user whether to check if it is repeated in other sections.
- Choose the simple solution. Unlikely cases are solved when they appear.
- Distinguish what has been checked from what can only be seen on Windows.

### Standard and calculation

- The reference of the application is the European standard, EN 15273. UIC leaflets are only context.
- EN 15273 prevails over the examples of CEN/TR 15273-5. If they differ, say so and cite the clause or the formula.
- The citation of the clause or the formula goes in the answers and in the documentation, not in the breakdowns of the application.
- If an instruction of the user contradicts the standard, warn them before applying it, with the formula, the effect in millimetres and whether it is on the unsafe side.
- Compare the results between gauges, because passing tests may be checking a wrong criterion.
- Do not invent data. If a value is missing, leave it blank and say so.

### Interface

- Short texts and compact tables, with indentation that makes the sums clear.
- Breakdowns work like a budget, with subtotals that add up to the total and the same detail for all the gauges.
- Show only the terms that take part in the calculation.
- Coefficients are shown with the decimals they have in the database (1.2 and not 1.2000).
- Yes or no options are toggles.
- A disabled control keeps its appearance and explains the reason in italics.
- Errors are shown next to the value, with the valid range. If the formulas allow it, warn and go on calculating.
- Default values go in editable files, outside the code.
- Check every change in English and in Spanish.

### Technical documents

- Improve the wording of the user's paragraphs instead of copying them literally, and do not introduce concepts that the standard does not use.
- Write brief conclusions, without specific values from the examples, and check the coherence of the whole after reordering.

## Commands

```
npm install        # with legacy-peer-deps (see .npmrc)
npm test           # Vitest
npm run typecheck  # tsc --noEmit
npm run dev        # the interface in the browser (http://localhost:1420), without files
npm run preview    # builds the interface and prepares preview/ to publish it as a Claude page
npm run tauri dev  # the desktop application in development (needs Windows or the WebView libraries)
npm run tauri build
```

To review interface changes without building the application, the preview is published as a Claude page, an Artifact titled **«App-Preview»**, with `preview/index.html` and its files `editor.js` and `editor.css`. Each user has their own, private in their Claude account, built from their branch. **Every time the user asks to add or change a feature, this Artifact is also updated** (`npm run preview`, and publishing over the page with that title among the user's own Artifacts, or creating it if there is none) so that the user can check the changes. It is a single page for all the conversations of the user and shows the work of the last one that updated it, so say which branch it shows. It uses the browser platform: it does not open or save files and it asks with a window of the page. The installer is only built when a block is finished.

Icons are generated with `npx tauri icon src-tauri/icon.svg`. On Linux, the Rust part is checked for Windows with `cargo check --target x86_64-pc-windows-msvc` inside `src-tauri/`.

## Publishing

Only the maintainer (see «Git») raises the version, builds installers to distribute and publishes. Contributors do not change the version number in their pull requests.

### Numbering

The version is **three numbers** (`0.2.1285`), the ones that Cargo, npm, Tauri and the Windows installer accept.

1. **First**: always 0 until there is a stable version. Only the user changes it.
2. **Second**: major feature milestones (from 0.2.x to 0.3.0). Only the user changes it, with their express authorisation.
3. **Third**: **it goes up on every build**, local or GitHub, without the user asking, and the same number is never built twice. This way the installer recognises that it installs a newer version than the installed one. Each number admits up to 65535 (installer limit), so length is not a problem.

The version is the same in five files: `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` (the `rail-gauging-kit` entry), `package.json` and `package-lock.json` (twice). `tests/version.test.ts` fails if they do not match. Each build raises the number, commits and pushes to `main`, so that the online repository says which version is current. As the third number goes up with local builds and only some are published, the GitHub releases have gaps (0.2.5, then 0.2.9): this is normal.

### Two ways of building

Building is done in a cloud session of the «rail-gauging-kit» environment. There is a dedicated session, with a cheap model, to which the user says «build»; any other can also do it.

- **Local mode** (the default when the user says «build»): it creates the installer here, from Linux, without spending GitHub Actions minutes and without publishing anything.
  1. `git switch main` and `git pull`. What is built is what is integrated in `main`: if the branch of the conversation has work that is not, tell the user before going on.
  2. Raise the third number in the five files, and commit and push to `main`. This push does not launch any workflow.
  3. `bash scripts/installer-windows.sh`, which leaves in `output/` the installer `RailGaugingKit-Setup-X.Y.Z.exe`. The first build of a session takes several minutes.
  4. Compress the installer into `output/RailGaugingKit-Setup-X.Y.Z.zip` (`zip` from inside `output/`, only with the `.exe`) and send that zip to the user, with its version and the SHA-256 of the `.exe`. The zip is necessary because the download of a bare `.exe` from the application is blocked. If the user wants it on GitHub, they create the release by hand and upload the file.
- **GitHub mode** (only when the user says «publish», «upload to GitHub» or similar): it publishes a release from GitHub Actions.
  1. Steps 1 and 2 of the local mode.
  2. Launch the `Application` workflow (`.github/workflows/app.yml`) with the session's Actions tool. It is only launched by hand, not on pushes to `main`. It builds on Windows (about 10 minutes, which count double in the minutes quota), passes the tests and creates the release `app-vX.Y.Z` with the installer, its SHA-256 in the description and `latest.json`. **Publishing offers the update to all the installed applications**, which look for new versions in the latest release; local builds are not announced to anyone.
  3. Wait for it to finish, checking the run every few minutes, and tell the user the result and the link to the release. In this mode the session cannot attach the `.exe`: the user downloads it from the release.

The updates are signed with a key of their own: the public one is in `plugins.updater.pubkey` of `src-tauri/tauri.conf.json` and the private one, with its password, in the repository secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Without them the workflow stops before building. The private key is never written in the repository or in a conversation, and the public one is not changed: the installed applications would reject the new versions.

If something fails and is not routine (a Rust or TypeScript build error, a version that does not match), the user is told the error and no code is changed. The environment setup script installs cargo-xwin 0.23.1, the `x86_64-pc-windows-msvc` target, LLVM 18, NSIS and zip, and the environment allows `aka.ms` and `download.visualstudio.microsoft.com`, from where cargo-xwin downloads the Windows libraries. This session cannot create Releases or push or delete tags directly: the workflow creates the release.

## Git

Small commits, one per feature.

How the work reaches `main` depends on who the user of the session is. The maintainer is the GitHub account `riclombardi`; `gh api user --jq .login` tells which account the session uses. If it cannot be determined, ask the user before switching branches, committing or pushing.

### Contributors

Anyone who is not the maintainer works on a branch or a fork, as they prefer, and proposes the changes with a pull request to `main`. They do not integrate, raise the version or publish.

### Maintainer

**Each conversation works on a branch of its own, for as long as the conversation lasts**, because several may be open at the same time on different tasks. `main` only holds finished work, approved by the user.

1. **Branch.** It is the one the session starts on (`claude/...`). If the session starts on `main`, or its branch no longer exists, create it from an updated `main`, with the name given in the configuration of the session if there is one. Commits are made and pushed only there; check the branch before each commit. Never work on the branch of another conversation.
2. **Keeping it up to date.** At the start of each task and before integrating, `git fetch origin main` and `git merge origin/main`. Conflicts are solved keeping the intention of both sides; if they are not compatible, ask the user. The branch is never rebased or force-pushed.
3. **Integrating.** Only when the user asks («integrate», «integra» or similar): bring `main` in, check that `npm run typecheck` and `npm test` pass, push, open a pull request to `main` and merge it with a **merge commit** (`merge_method=merge`), never squash or rebase, because the branch stays alive and its commits would come back as conflicts. Then `git fetch origin main`, `git merge --ff-only origin/main` and push, and the branch goes on with the next task.
4. **Closing.** Integrating and deleting the branch are the responsibility of the user, who asks for them: Claude does neither on its own, nor gives notice of old branches. When asked to delete a branch, first check `git log origin/main..<branch>` and uncommitted changes: if something has not been integrated, tell the user before deleting it.

The version is only raised, and installers are only built and published, from `main` (see «Publishing»). Raising it is the only commit made directly on `main`; afterwards, go back to the branch of the conversation and bring `main` in.
