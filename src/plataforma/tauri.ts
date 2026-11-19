// Plataforma de la aplicación de escritorio: comandos de src-tauri y tauri-plugin-dialog.
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ask, open, save } from '@tauri-apps/plugin-dialog';
import type { FiltroFicheros, Plataforma } from './plataforma';

const filtrosTauri = (filtros: FiltroFicheros[]) => filtros.map((f) => ({ name: f.nombre, extensions: f.extensiones }));

export function plataformaTauri(): Plataforma {
  return {
    async elegirParaAbrir(titulo, filtros) {
      const ruta = await open({ title: titulo, multiple: false, directory: false, filters: filtrosTauri(filtros) });
      return typeof ruta === 'string' ? ruta : null;
    },
    async elegirParaGuardar(titulo, sugerido, filtros) {
      return (await save({ title: titulo, defaultPath: sugerido, filters: filtrosTauri(filtros) })) ?? null;
    },
    leer: (ruta) => invoke<string>('leer_fichero', { ruta }),
    escribir: (ruta, contenido) => invoke<void>('escribir_fichero', { ruta, contenido }),
    preguntar: (texto, titulo) => ask(texto, { title: titulo, kind: 'warning' }),
    temaVentana(tema) {
      void getCurrentWindow().setTheme(tema);
    },
    alCerrar(puedeCerrar) {
      void getCurrentWindow().onCloseRequested(async (evento) => {
        if (!(await puedeCerrar())) evento.preventDefault();
      });
    },
  };
}

/** ¿Corre la página dentro de la aplicación de escritorio? */
export function enTauri(): boolean {
  return '__TAURI_INTERNALS__' in window;
}
