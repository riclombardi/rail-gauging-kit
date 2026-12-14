// Vite builds the interface into dist/, which Tauri embeds in the application. In development, `tauri dev` serves it on port 1420. No internet
// resources: everything goes inside the application.
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths: the same build serves Tauri and the published preview.
  base: './',
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { outDir: 'dist', target: 'es2022', emptyOutDir: true },
});
