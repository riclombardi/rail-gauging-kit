// Writes latest.json, the file where the installed applications look for new versions (SPEC.md, section 10): the version, where its installer is,
// its signature and the formats of the files it reads, so that the application can warn before updating if they change. Usage: node scripts/update-manifest.mjs <version> <installer name> <signature file> > latest.json
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const REPOSITORY = 'https://github.com/riclombardi/rail-gauging-kit';

/** The manifest the Tauri updater expects. `date` is that of the publication. */
export function updateManifest(version, installer, signature, formats, date) {
  return {
    version,
    pub_date: date.toISOString(),
    formats,
    platforms: {
      'windows-x86_64': { signature: signature.trim(), url: `${REPOSITORY}/releases/download/app-v${version}/${installer}` },
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [version, installer, signatureFile] = process.argv.slice(2);
  if (!version || !installer || !signatureFile) throw new Error('Usage: update-manifest.mjs <version> <installer name> <signature file>');
  const formats = JSON.parse(readFileSync(new URL('../src/core/schemaVersions.json', import.meta.url), 'utf8'));
  console.log(JSON.stringify(updateManifest(version, installer, readFileSync(signatureFile, 'utf8'), formats, new Date()), null, 2));
}
