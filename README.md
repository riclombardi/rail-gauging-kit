# Rail Gauging Kit

Free and open-source desktop application to calculate railway gauges with the kinematic method of the European standard EN 15273.

> [!WARNING]
> **Use at your own risk.** This application is in early development and is intended for educational, research and informational purposes. The calculation is incomplete and has not been independently validated, and no formal validation is planned. See the [disclaimer](#disclaimer).

## What it does today

- **Gauging method.** Only the kinematic method is currently supported.
- **Infrastructure gauge.**
  - Nominal, Limit and Verification Installation Gauge.
  - Projects with several track sections. You describe the track alignment (speed, horizontal and vertical radii, cant, cant deficiency), choose a reference gauge, the track allowances, and the application calculates the installation gauge and draws it at once over the reference profile.
  - Projects and libraries are saved as JSON files wherever you want.
  - Combination of quasi-static and random effects (aka recovery of the quasi-static effect) is supported.
- **Pantograph gauge.** Mechanical and electrical gauge calculation, with the vehicle stopped and running, and the data of the overhead contact line. You can configure your own overhead and pantograph library with the f_s, f_ws and f_wa values, as well as the electrical clearances (M_elec). Data of Spanish overhead lines, which are publicly available, are included as an example.
- **Gauge library.** Reference profiles and associated rules for the interoperable gauges and others (such as G1, GA, GB, GC). You can view them, edit or even create new ones for your own rail system or investigation.
- **Track allowances library.** Values for the calculation of the allowances due to random phenomena according to EN 15273-3:2025 Annex A. You can also edit or create new sets.
- **Languages.** English and Spanish supported. Open to collaborations for new translations.
- **Modes.** Gauges and track allowances are read-only until you switch on *Experimental mode* in the settings.

## What is still missing

**To be implemented in the short term**
- Export to DXF and to the clipboard for AutoCAD

**Later implementation**
- Rolling stock gauge
- Absolute gauging

## Installation

The application runs on Windows 10 and 11, it works in the APPDATA user folder and does not require administrator rights.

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

## Disclaimer

This application is not a certified engineering tool. It is provided as is, without warranty of any kind, and its results may contain errors or be out of date with respect to the standard.

If you use the results, you do so at your own risk. You are responsible for checking them against the current edition of the standard and the applicable regulations, and for having them reviewed by a qualified professional before any decision that affects design, approval or safety. To the extent permitted by law, the authors and contributors accept no liability for any damage arising from the use of the application.

The intended purposes stated here describe the aim of the project and do not restrict the rights granted by the licence. The full warranty and liability terms are in sections 15 to 17 of the [licence](LICENSE).

## About the standard

This project is an independent implementation. It is not affiliated with, endorsed or certified by CEN or any national standards body.

The repository does not contain the text or figures of EN 15273. The default libraries do contain numerical values and formulas used by the method: the coordinates of the reference profiles, their associated rules and track parameters. The licence below covers this implementation; any rights in the standard remain with their owners.

This application does not replace the standard. To apply it, obtain the current edition from CEN's national members, and check the values of the libraries against it.

## License

[GNU Affero General Public License v3.0](LICENSE) or later. You can use, study, change and share the application. If you distribute a modified version, or let others use it over a network, you must offer its source code under the same licence and keep the copyright notices.
