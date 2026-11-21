// Una sección de la aplicación: lo que se abre desde el menú de la izquierda (parámetros de vía,
// configuración y, más adelante, los ambientes de cálculo y la biblioteca de contornos). Cada sección
// pinta en su propio contenedor, que la aplicación oculta cuando se pasa a otra: así conserva lo que
// estaba haciendo. Las secciones son independientes entre sí.

export interface Seccion {
  readonly id: string;
  /** Pinta la sección en su contenedor. Se llama una vez. */
  montar(): void;
  /** Quita lo que la sección pintó y los oyentes que puso, para volver a crearla (por ejemplo, en otro idioma). */
  desmontar(): void;
  /** La sección pasa a estar a la vista: puede refrescar lo que toma de otras (por ejemplo, las bibliotecas). Opcional. */
  alMostrar?(): void;
  /** Título de la ventana mientras la sección está a la vista. */
  tituloVentana(): string;
  /** Al cerrar la aplicación: false si el usuario decide no cerrar (por ejemplo, por cambios sin guardar). */
  puedeCerrar(): Promise<boolean>;
}

/** Entrada del menú: su icono y cómo se crea la sección en un contenedor. */
export interface EntradaMenu {
  id: string;
  /** Clave del texto del menú y del título de la sección. */
  texto: string;
  icono: () => SVGSVGElement;
  crear: (contenedor: HTMLElement) => Seccion;
  /** Una línea horizontal en el menú, debajo de esta entrada, que la separa de las siguientes. */
  separadorDespues?: boolean;
}
