# Rail Gauging Kit

Free and open-source desktop application to calculate railway gauges with the kinematic method of the European standard EN 15273.

You describe the track (type, speed, curve radius, cant, cant deficiency, vertical radius), choose a reference gauge, and the application calculates the installation gauge and draws it at once over the reference profile.

![Infrastructure gauge section: reference gauge G1 with GI1 as solid lines and the installation gauge as dashed lines, for a curve with a radius of 400 m](docs/screenshot.png)

> [!WARNING]
> **Early development.** The calculation is incomplete and has not been independently validated. Do not use the results for design, approval or any decision that affects safety.

## What it does today

- **Infrastructure gauge.** Projects with several track sections, calculated with the nominal, limit or verification method. The calculation covers the projections in horizontal and vertical curves, track gauge widening, random phenomena and quasi-static effects.
- **Gauge library.** Reference profiles for upper and lower parts, such as G1, GA, GB, GC and GI1, each with its associated rules. You can view them, edit them and save your own collections.
- **Track parameter library.** Groups of tolerances by track type and speed, also editable.
- **Files you can keep.** Projects and libraries are saved as JSON files wherever you want. A project carries its own copy of the track parameters.
- **Spanish and English**, with light and dark themes.

Libraries are read-only until you switch on *Experimental mode* in the settings.

## What is still missing

- The remaining installation gauge formulas, including two of the three ways of combining quasi-static and random effects
- The pantograph gauge
- The rolling stock gauge
- Export to DXF and to the clipboard for AutoCAD
- Switching the drawing between the horizontal plane and the running plane

Other methods, such as absolute and comparative gauging, are planned for later.

## Installation

The application runs on Windows 10 and 11, and does not need administrator rights.

1. Download the installer from the [releases page](https://github.com/riclombardi/rail-gauging-kit/releases).
2. Run it. It installs the application for your user only.

The installer is not code-signed yet, so Windows may show a "Windows protected your PC" message. To continue, choose *More info* and then *Run anyway*. Each release gives the SHA-256 of its installer, so that you can check the download first.

Published versions are test versions and can be behind the code in this repository.

## Building from source

You need Node.js. To try the interface in a browser, without opening or saving files:

```
npm install
npm run dev
```

Then open <http://localhost:1420>. To run the tests:

```
npm test
```

To run or build the desktop application you also need Rust and the [Tauri prerequisites](https://tauri.app/start/prerequisites/):

```
npm run tauri dev
npm run tauri build
```

The application is written in TypeScript, with a thin desktop layer in Rust ([Tauri](https://tauri.app/)). All the calculation logic is in `src/core/`, as pure functions with tests. The design and its reasons are in [SPEC.md](SPEC.md).

## Contributing

Bug reports, corrections and solved cases to check the calculation against are welcome in the [issues](https://github.com/riclombardi/rail-gauging-kit/issues). To propose a change, open a pull request against `main`. The project rules are in [CLAUDE.md](CLAUDE.md), which also guides the AI coding agents used in the development.

Please do not include text, tables or figures copied from a standard, or data from real projects or clients.

## About the standard

This project is an independent implementation. It is not affiliated with, endorsed or certified by CEN or any national standards body.

The repository does not contain the text or figures of EN 15273. The default libraries do contain numerical values and formulas used by the method: the coordinates of the reference profiles, their associated rules and track parameters. The licence below covers this implementation; any rights in the standard remain with their owners.

This application does not replace the standard. To apply it, obtain the current edition from CEN's national members, and check the values of the libraries against it.

## License

[GNU Affero General Public License v3.0](LICENSE) or later. You can use, study, change and share the application. If you distribute a modified version, or let others use it over a network, you must offer its source code under the same licence and keep the copyright notices.
