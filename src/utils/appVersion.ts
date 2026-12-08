/**
 * Fuente única de verdad para la versión de Aluminero Pro.
 * Se consume en el menú lateral (Aluminero Pro • vX.Y.Z), el panel de estado,
 * el Service Worker (public/sw.js sincronizado en dev/build vía vite.config.ts)
 * y los metadatos de index.html.
 */
export const APP_VERSION = '1.0.57';
export const APP_VERSION_LABEL = `v${APP_VERSION}`;
