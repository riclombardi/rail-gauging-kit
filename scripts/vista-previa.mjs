// Prepara la vista previa de la interfaz para publicarla como página de Claude: a partir de la
// compilación de Vite (dist/), escribe en vista-previa/ una página sin cabecera de documento (la añade
// la publicación) que carga los mismos CSS y JS, con nombres fijos (editor.css, editor.js) para que
// cada nueva publicación sustituya a la anterior. Se usa con `npm run vista-previa`.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const html = readFileSync('dist/index.html', 'utf8');
const css = [...html.matchAll(/href="\.\/(assets\/[^"]+\.css)"/g)].map((m) => m[1]);
const js = [...html.matchAll(/src="\.\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
if (js.length !== 1 || css.length > 1) throw new Error('La vista previa espera un solo JS y como mucho un CSS en dist/index.html');

rmSync('vista-previa', { recursive: true, force: true });
mkdirSync('vista-previa', { recursive: true });
copyFileSync(`dist/${js[0]}`, 'vista-previa/editor.js');
if (css[0]) copyFileSync(`dist/${css[0]}`, 'vista-previa/editor.css');
writeFileSync('vista-previa/index.html', [
  '<title>Vista previa del editor</title>',
  css[0] ? '<link rel="stylesheet" href="editor.css">' : '',
  '<main id="app"></main>',
  '<script type="module" src="editor.js"></script>',
  '',
].join('\n'));
console.log('vista-previa/: index.html, editor.js' + (css[0] ? ', editor.css' : ''));
