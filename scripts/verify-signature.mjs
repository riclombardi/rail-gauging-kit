// Checks that an installer is signed with the key the applications know, the public one of tauri.conf.json, so that a version they would reject is
// never published. Usage: node scripts/verify-signature.mjs <installer> <signature file>
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The data line of a minisign file (a key or a signature), which Tauri stores in base64: algorithm (2 bytes), key identifier (8) and content. */
function parse(base64) {
  const bytes = Buffer.from(Buffer.from(base64, 'base64').toString('utf8').split('\n')[1] ?? '', 'base64');
  return { id: bytes.subarray(2, 10), content: bytes.subarray(10) };
}

/** Is `signature` that of `file`, made with the private key of `publicKey`? */
export function isSignedWith(publicKey, signature, file) {
  const key = parse(publicKey);
  const signed = parse(signature);
  if (key.content.length !== 32 || signed.content.length !== 64 || !key.id.equals(signed.id)) return false;
  const jwk = { kty: 'OKP', crv: 'Ed25519', x: key.content.toString('base64url') };
  return verify(null, createHash('blake2b512').update(file).digest(), createPublicKey({ key: jwk, format: 'jwk' }), signed.content);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [installer, signatureFile] = process.argv.slice(2);
  if (!installer || !signatureFile) throw new Error('Usage: verify-signature.mjs <installer> <signature file>');
  const config = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'));
  if (!isSignedWith(config.plugins.updater.pubkey, readFileSync(signatureFile, 'utf8'), readFileSync(installer))) {
    console.error('The installer is not signed with the private key of plugins.updater.pubkey: check the secret TAURI_SIGNING_PRIVATE_KEY.');
    process.exit(1);
  }
  console.log('The signature matches the public key of the application.');
}
