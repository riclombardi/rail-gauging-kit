// Writes latest.json, the file where the installed applications look for new versions (SPEC.md, section 10): the version, where its installer is and
// its signature. Usage: node scripts/update-manifest.mjs <version> <installer name> <signature file> > latest.json
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const REPOSITORY = 'https://github.com/riclombardi/rail-gauging-kit';

/** The manifest the Tauri updater expects. `date` is that of the publication. */
export function updateManifest(version, installer, signature, date) {
  return {
    version,
    pub_date: date.toISOString(),
    platforms: {
      'windows-x86_64': { signature: signature.trim(), url: `${REPOSITORY}/releases/download/app-v${version}/${installer}` },
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [version, installer, signatureFile] = process.argv.slice(2);
  if (!version || !installer || !signatureFile) throw new Error('Usage: update-manifest.mjs <version> <installer name> <signature file>');
  console.log(JSON.stringify(updateManifest(version, installer, readFileSync(signatureFile, 'utf8'), new Date()), null, 2));
}
