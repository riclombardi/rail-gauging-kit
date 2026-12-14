// Prepares the interface preview to publish it as a Claude page: from the Vite build (dist/), it writes in vista-previa/ a page without a document
// head (which publishing adds) that loads the same CSS and JS, with fixed names (editor.css, editor.js) so that each new publication replaces the
// previous one. It is used with `npm run vista-previa`.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const html = readFileSync('dist/index.html', 'utf8');
const css = [...html.matchAll(/href="\.\/(assets\/[^"]+\.css)"/g)].map((m) => m[1]);
const js = [...html.matchAll(/src="\.\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
if (js.length !== 1 || css.length > 1) throw new Error('The preview expects a single JS and at most one CSS in dist/index.html');

rmSync('vista-previa', { recursive: true, force: true });
mkdirSync('vista-previa', { recursive: true });
copyFileSync(`dist/${js[0]}`, 'vista-previa/editor.js');
if (css[0]) copyFileSync(`dist/${css[0]}`, 'vista-previa/editor.css');
writeFileSync('vista-previa/index.html', [
  '<title>App-Preview</title>',
  css[0] ? '<link rel="stylesheet" href="editor.css">' : '',
  '<div id="app"></div>',
  '<script type="module" src="editor.js"></script>',
  '',
].join('\n'));
console.log('vista-previa/: index.html, editor.js' + (css[0] ? ', editor.css' : ''));
