import { lazy } from 'react';

// Agrupación lógica de vistas lazy para reducir fragmentación de chunks y acelerar el arranque inicial
export const AdminDashboardView = lazy(() =>
  import('./AdminDashboardView').then((m) => ({ default: m.AdminDashboardView }))
);

export const HojaCotizacionView = lazy(() =>
  import('./HojaCotizacionView').then((m) => ({ default: m.HojaCotizacionView }))
);
export const HistorialCotizacionesView = lazy(() =>
  import('./HistorialCotizacionesView').then((m) => ({ default: m.HistorialCotizacionesView }))
);
export const LevantamientoRapido = lazy(() =>
  import('./LevantamientoRapido').then((m) => ({ default: m.LevantamientoRapido }))
);

export const ModulacionCortesView = lazy(() =>
  import('./ModulacionCortesView').then((m) => ({ default: m.ModulacionCortesView }))
);
export const VidrioOptimizerView = lazy(() =>
  import('./VidrioOptimizerView').then((m) => ({ default: m.VidrioOptimizerView }))
);
export const InventarioView = lazy(() =>
  import('./InventarioView').then((m) => ({ default: m.InventarioView }))
);
export const TallerView = lazy(() =>
  import('./TallerView').then((m) => ({ default: m.TallerView }))
);

export const VideoTutorialesView = lazy(() => import('./VideoTutorialesView'));
export const PortalProveedoresView = lazy(() =>
  import('./PortalProveedoresView').then((m) => ({ default: m.PortalProveedoresView }))
);
export const BolsaMaterialesView = lazy(() =>
  import('./BolsaMaterialesView').then((m) => ({ default: m.BolsaMaterialesView }))
);
export const CatalogoView = lazy(() =>
  import('./NotasAndCatalogoViews').then((m) => ({ default: m.CatalogoView }))
);
export const NotasView = lazy(() =>
  import('./NotasAndCatalogoViews').then((m) => ({ default: m.NotasView }))
);
