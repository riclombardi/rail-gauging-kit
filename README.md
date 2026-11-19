# free-rail-gauging

Free and open-source desktop application to calculate railway gauges (clearance gauges for infrastructure and rolling stock) according to the European standard EN 15273.

It runs on Windows without administrator rights. The interface is built with web technology (TypeScript, SVG) inside its own window, using Tauri and the WebView2 engine included in Windows. Contours are drawn interactively, in the horizontal plane or in the running plane (with cant), and can be exported to DXF or pasted into AutoCAD.

The application is organised in sections: rolling stock and infrastructure (kinematic method, with other methods such as absolute and comparative gauging planned), editable libraries of reference profiles with their rules and of track parameters, and general settings.

## Status

Early development. The architecture has been validated on the target machines; the application itself has not been written yet. `prueba-tauri/` is a minimal Tauri application used as a starting point.

The user interface will be in Spanish first, with translations planned. Project documentation (`SPEC.md`, `CLAUDE.md`) is in Spanish.

## License

[GNU Affero General Public License v3.0](LICENSE).

This project implements calculation methods described in EN 15273. It does not include the text, tables or figures of the standard, which is protected by copyright and must be obtained from CEN or its national members. Reference profiles, their rules and track parameters are entered or imported by each user into editable libraries.
