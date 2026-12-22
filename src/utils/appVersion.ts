/**
 * Fuente única de verdad para la versión de Aluminero Pro.
 * Se consume en el menú lateral (Aluminero Pro • vX.Y.Z), el panel de estado,
 * el Service Worker (public/sw.js sincronizado en dev/build vía vite.config.ts)
 * y los metadatos de index.html.
 */
export const APP_VERSION: string = '1.0.97';
export const APP_VERSION_SHORT: string = 'v1.0.97';
export const APP_VERSION_LABEL: string = `v${APP_VERSION}`;

export interface AppVersionReleaseEntry {
  version: string;
  shortLabel: string;
  title: string;
  summary: string;
}

export const APP_VERSION_HISTORY: AppVersionReleaseEntry[] = [
  {
    version: '1.0.97',
    shortLabel: 'v1.0.97',
    title: 'Logo resaltado en Ticket PNG, WhatsApp limpio sin montos, Estatus simplificado y caché PWA v1.0.97',
    summary:
      'Contenedor redondeado claro (#f1f5f9, borde 2px blanco semitransparente y sombra suave) para el logo en tickets PNG 4:5 (Anticipo y Liquidación Total); mensajes de WhatsApp de presupuesto interactivo y cotización formal en PDF sin montos ni porcentajes con saludo adaptable; pantalla de Estatus con tarjetas superiores interactivas de filtro (borde azul rey activo), barra limpia con buscador + Todas y pb-24 inferior; versión v1.0.97 y caché PWA alumineropro-v1.0.97.',
  },
  {
    version: '1.0.96',
    shortLabel: 'v1.0.96',
    title: 'Inicio según plan, retiro de ejemplo rápido, Ticket de Liquidación Total 4:5 y caché PWA v1.0.96',
    summary:
      'QuickStartHero exclusivo para plan gratuito y acceso directo a ¿Qué vamos a trabajar? en cuentas con licencia activa (PRO, socio fundador, cortesía o vitalicia/perpetua); retiro completo de Ver ejemplo rápido; variante automática Ticket de Liquidación Total 4:5 (1080 × 1350 px) con insignia verde Proyecto liquidado, historial cronológico completo de abonos, saldo $0.00 en verde y aviso azul de cierre; versión única v1.0.96 y caché PWA alumineropro-v1.0.96.',
  },
  {
    version: '1.0.95',
    shortLabel: 'v1.0.95',
    title: 'Ticket de Anticipo 4:5 (1080×1350), marca blanca abierta, inicio simplificado, embudo y respaldo seguro',
    summary:
      'Ticket de Anticipo vertical 4:5 (1080 × 1350 px) con muescas laterales, zigzag inferior, WhatsApp en pares y ubicación deduplicada; marca blanca abierta en las 3 cotizaciones gratis con pie discreto solo en plan gratuito; pantalla inicial simplificada (QuickStartHero) con prueba de 3 días contextual; medición no bloqueante del embudo (aluminero_funnel_v1); respaldo y restauración inteligente sin duplicar folios ni tocar licencias vitalicias/cortesías; versión única v1.0.95 y caché PWA alumineropro-v1.0.95.',
  },
  {
    version: '1.0.94',
    shortLabel: 'v1.0.94',
    title: 'Inicio en modo Básico por defecto, pantalla gratuita despejada y versión v1.0.94 uniforme',
    summary:
      'Inicialización por defecto en modo Básico para usuarios nuevos respetando cambio manual a Experto, ocultamiento del globo flotante automático del robot en versión gratuita hasta tocarlo, espacio inferior pb-24 contra empalmes, selector de Estado exclusivo dentro de Bolsa de Materiales en modo Básico y versión v1.0.94 uniforme en encabezado y pie de página.',
  },
  {
    version: '1.0.93',
    shortLabel: 'v93',
    title: 'Botón de Ejemplo Rápido exclusivo de Modo Gratuito y vista de ejemplo limpia',
    summary:
      'El botón ⚡ Ver ejemplo rápido (Ventana 2.00 x 1.50 m) solo se muestra en versión gratuita (oculto en planes PRO y Vitalicio) y la vista de ejemplo conserva únicamente la tabla de despiece por perfil y el bloque claro ✓ Tramos de 6.10 ya acomodados.',
  },
  {
    version: '1.0.92',
    shortLabel: 'v92',
    title: 'Límite de 3 Cotizaciones Gratis, Ejemplo Rápido en 1 Clic y Panel Admin Unificado',
    summary:
      'Límite de 3 cotizaciones en modo gratuito con aviso limpio a Planes PRO, botón de ejemplo rápido de Ventana 2.00 x 1.50 m sin descontar cotizaciones y Panel de Administrador unificado en 3 secciones con deduplicación por teléfono.',
  },
  {
    version: '1.0.91',
    shortLabel: 'v91',
    title: 'Envío de Ticket PNG Limpio por WhatsApp (Sin Texto Duplicado)',
    summary:
      'En móviles comparte únicamente la imagen PNG del ticket sin el bloque largo de texto repetido; en escritorio descarga el PNG y abre WhatsApp con un mensaje corto de una sola línea.',
  },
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
