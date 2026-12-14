import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const leer = (ruta: string) => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8');

/** The version each file declares, where the build tools store it. */
function versiones(): Record<string, string | undefined> {
  const paquete = JSON.parse(leer('package.json')) as { version?: string };
  const bloqueo = JSON.parse(leer('package-lock.json')) as { version?: string; packages?: Record<string, { version?: string }> };
  const tauri = JSON.parse(leer('src-tauri/tauri.conf.json')) as { version?: string };
  const cargo = /^version\s*=\s*"([^"]+)"/m.exec(leer('src-tauri/Cargo.toml'))?.[1];
  const cargoBloqueo = /name = "rail-gauging-kit"\r?\nversion = "([^"]+)"/.exec(leer('src-tauri/Cargo.lock'))?.[1];
  return {
    'package.json': paquete.version,
    'package-lock.json': bloqueo.version,
    'package-lock.json (root package)': bloqueo.packages?.['']?.version,
    'src-tauri/tauri.conf.json': tauri.version,
    'src-tauri/Cargo.toml': cargo,
    'src-tauri/Cargo.lock': cargoBloqueo,
  };
}

describe('application version', () => {
  it('it is the same in all the files that store it: each build raises it in all of them at once', () => {
    const v = versiones();
    expect(Object.values(v).every((x) => x !== undefined), JSON.stringify(v)).toBe(true);
    expect(new Set(Object.values(v)).size, JSON.stringify(v, null, 2)).toBe(1);
  });

  it('they are three numbers (semver), with the first at 0 until there is a stable version, and the third grows with every build', () => {
    const [version] = Object.values(versiones());
    expect(version).toMatch(/^0\.\d+\.\d+$/);
    const [, , tercero] = version!.split('.').map(Number);
    expect(tercero).toBeLessThanOrEqual(65535); // the limit of each number in the version written by the Windows installer
  });
});
