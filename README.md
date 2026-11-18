# free-rail-gauging

Free and open-source software to calculate railway gauges (clearance gauges for infrastructure and rolling stock) according to the European standard EN 15273.

It runs locally on Windows without administrator rights: a small local server (the official Node.js runtime) and a web interface in the browser. Contours are drawn interactively, with and without cant, and can be exported to DXF or pasted into AutoCAD.

## Status

Early development. The repository currently contains an environment test kit (`prueba-entorno/`) that checks the planned architecture on a target machine. The application itself has not been written yet.

The user interface will be in Spanish first, with translations planned. Project documentation (`SPEC.md`, `CLAUDE.md`) is in Spanish.

## License

[GNU Affero General Public License v3.0](LICENSE).

This project implements calculation methods described in EN 15273. It does not include the text, tables or figures of the standard, which is protected by copyright and must be obtained from CEN or its national members.
