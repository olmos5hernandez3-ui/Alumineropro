/**
 * Fuente única de verdad para la versión de Aluminero Pro.
 * Se consume en el menú lateral (Aluminero Pro • vX.Y.Z), el panel de estado,
 * el Service Worker (public/sw.js sincronizado en dev/build vía vite.config.ts)
 * y los metadatos de index.html.
 */
export const APP_VERSION = '1.0.90';
export const APP_VERSION_SHORT = 'v90';
export const APP_VERSION_LABEL = `v${APP_VERSION}`;

export interface AppVersionReleaseEntry {
  version: string;
  shortLabel: string;
  title: string;
  summary: string;
}

export const APP_VERSION_HISTORY: AppVersionReleaseEntry[] = [
  {
    version: '1.0.90',
    shortLabel: 'v90',
    title: 'Tickets Visuales por WhatsApp, Botones Activos 50%/60% y Pie de Página Limpio',
    summary:
      'Resaltado azul activo en los botones rápidos de anticipo (50% y 60%), envío directo de la imagen PNG del ticket visual por WhatsApp (Web Share API con respaldo automático en escritorio) y formato limpio de versión en el pie de página.',
  },
  {
    version: '1.0.89',
    shortLabel: 'v89',
    title: 'Puerta Batiente Nacional Serie 3" (8550, 9236, 7842 y 9082)',
    summary:
      'Configuración exclusiva de 4 perfiles oficiales de Extrusiones Metálicas con dimensiones reales (pulgadas y mm), secciones SVG exactas e integración automática de Intermedio 9082 en puertas seccionadas.',
  },
  {
    version: '1.0.88',
    shortLabel: 'v88',
    title: 'Puerta Batiente Nacional Estándar, Tarifas Protegidas y Filtro de Tráfico Real',
    summary:
      'Corrección de perfiles de Puerta Batiente Nacional (8550 + 9204/9207/9187/9183/6370), edición protegida de tarifas y filtro de tráfico real en el Panel de Administrador.',
  },
];
