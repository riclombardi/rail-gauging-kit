// Vite compila la interfaz a dist/, que Tauri incorpora a la aplicación. En desarrollo, `tauri dev` la
// sirve en el puerto 1420. Sin recursos de internet: todo va dentro de la aplicación.
import { defineConfig } from 'vite';

export default defineConfig({
  // Rutas relativas: la misma compilación sirve para Tauri y para la vista previa publicada.
  base: './',
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { outDir: 'dist', target: 'es2022', emptyOutDir: true },
});
