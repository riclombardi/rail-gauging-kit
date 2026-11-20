import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const leer = (ruta: string) => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8');

/** La versión que declara cada fichero donde la guardan las herramientas de compilación. */
function versiones(): Record<string, string | undefined> {
  const paquete = JSON.parse(leer('package.json')) as { version?: string };
  const bloqueo = JSON.parse(leer('package-lock.json')) as { version?: string; packages?: Record<string, { version?: string }> };
  const tauri = JSON.parse(leer('src-tauri/tauri.conf.json')) as { version?: string };
  const cargo = /^version\s*=\s*"([^"]+)"/m.exec(leer('src-tauri/Cargo.toml'))?.[1];
  const cargoBloqueo = /name = "free-rail-gauging"\r?\nversion = "([^"]+)"/.exec(leer('src-tauri/Cargo.lock'))?.[1];
  return {
    'package.json': paquete.version,
    'package-lock.json': bloqueo.version,
    'package-lock.json (paquete raíz)': bloqueo.packages?.['']?.version,
    'src-tauri/tauri.conf.json': tauri.version,
    'src-tauri/Cargo.toml': cargo,
    'src-tauri/Cargo.lock': cargoBloqueo,
  };
}

describe('versión de la aplicación', () => {
  it('es la misma en todos los ficheros que la guardan: cada compilación la sube en todos a la vez', () => {
    const v = versiones();
    expect(Object.values(v).every((x) => x !== undefined), JSON.stringify(v)).toBe(true);
    expect(new Set(Object.values(v)).size, JSON.stringify(v, null, 2)).toBe(1);
  });

  it('son tres números (semver), con el primero a 0 hasta que haya una versión estable, y el tercero crece con cada compilación', () => {
    const [version] = Object.values(versiones());
    expect(version).toMatch(/^0\.\d+\.\d+$/);
    const [, , tercero] = version!.split('.').map(Number);
    expect(tercero).toBeLessThanOrEqual(65535); // el límite de cada número en la versión que graba el instalador de Windows
  });
});
