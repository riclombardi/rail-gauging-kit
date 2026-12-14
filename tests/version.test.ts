import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (filePath: string) => readFileSync(new URL(`../${filePath}`, import.meta.url), 'utf8');

/** The version each file declares, where the build tools store it. */
function versions(): Record<string, string | undefined> {
  const pkg = JSON.parse(read('package.json')) as { version?: string };
  const lock = JSON.parse(read('package-lock.json')) as { version?: string; packages?: Record<string, { version?: string }> };
  const tauri = JSON.parse(read('src-tauri/tauri.conf.json')) as { version?: string };
  const cargo = /^version\s*=\s*"([^"]+)"/m.exec(read('src-tauri/Cargo.toml'))?.[1];
  const cargoLock = /name = "rail-gauging-kit"\r?\nversion = "([^"]+)"/.exec(read('src-tauri/Cargo.lock'))?.[1];
  return {
    'package.json': pkg.version,
    'package-lock.json': lock.version,
    'package-lock.json (root package)': lock.packages?.['']?.version,
    'src-tauri/tauri.conf.json': tauri.version,
    'src-tauri/Cargo.toml': cargo,
    'src-tauri/Cargo.lock': cargoLock,
  };
}

describe('application version', () => {
  it('it is the same in all the files that store it: each build raises it in all of them at once', () => {
    const v = versions();
    expect(Object.values(v).every((x) => x !== undefined), JSON.stringify(v)).toBe(true);
    expect(new Set(Object.values(v)).size, JSON.stringify(v, null, 2)).toBe(1);
  });

  it('they are three numbers (semver), with the first at 0 until there is a stable version, and the third grows with every build', () => {
    const [version] = Object.values(versions());
    expect(version).toMatch(/^0\.\d+\.\d+$/);
    const [, , third] = version!.split('.').map(Number);
    expect(third).toBeLessThanOrEqual(65535); // the limit of each number in the version written by the Windows installer
  });
});
