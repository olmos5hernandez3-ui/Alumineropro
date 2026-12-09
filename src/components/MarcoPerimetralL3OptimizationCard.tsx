import React from 'react';
import { Scissors, Ruler, Recycle, AlertTriangle } from 'lucide-react';
import type { MarcoPerimetralL3OptimizationResult } from '../utils/modulacionLogic';

interface MarcoPerimetralL3OptimizationCardProps {
  id?: string;
  optimization: MarcoPerimetralL3OptimizationResult;
  compact?: boolean;
}

const CUT_BAR_COLORS = [
  '#1D4ED8',
  '#0284C7',
  '#0D9488',
  '#4F46E5',
  '#0369A1',
  '#2563EB',
];

export const MarcoPerimetralL3OptimizationCard: React.FC<
  MarcoPerimetralL3OptimizationCardProps
> = ({ id = 'marco-perimetral-l3-opt', optimization, compact = false }) => {
  if (!optimization || optimization.perfilesMarco.length === 0) return null;

  return (
    <section
      id={id}
      data-testid="marco-perimetral-l3-optimization"
      className={`rounded-2xl border-2 border-blue-500/45 bg-white text-slate-900 shadow-sm overflow-hidden ${
        compact ? 'p-3 mt-3' : 'p-4'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-200">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-700 text-white text-[10.5px] font-black uppercase tracking-wide">
              <Scissors className="w-3 h-3" aria-hidden="true" />
              Marco Perimetral Línea 3&quot;
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10.5px] font-extrabold">
              {optimization.brandLabel}
            </span>
            {optimization.conMosquitero && (
              <span className="px-2 py-0.5 rounded-md bg-teal-600 text-white text-[10.5px] font-extrabold">
                Con Mosquitero
              </span>
            )}
            <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-300 text-slate-700 mono text-[10.5px] font-extrabold">
              Barras {optimization.largoBarraM.toFixed(2)} m
            </span>
          </div>
          <h3 className="m-0 text-[14.5px] sm:text-[15.5px] font-black text-slate-900 leading-tight">
            Optimización de Tramos y Sobrantes — Marco Perimetral 3&quot; (6.10 m)
          </h3>
          <p className="m-0 text-[11.5px] text-slate-600 mt-0.5">
            Distribución exacta de cortes aprovechados y retazo útil resultante sobre barras estándar de{' '}
            <strong className="mono">{optimization.largoBarraCm} cm (6.10 m)</strong>
          </p>
        </div>

        <div className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-right shrink-0 shadow-sm">
          <span className="block text-[10px] font-bold uppercase tracking-wide opacity-90">
            Aprovechamiento Marco
          </span>
          <strong className="mono text-[17px] font-black leading-none">
            {optimization.aprovechamientoGlobalPct}%
          </strong>
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 my-3">
        <div className="p-2.5 rounded-xl bg-slate-50 border border-blue-200">
          <span className="flex items-center gap-1 text-[10.5px] font-extrabold uppercase text-blue-700">
            <Ruler className="w-3 h-3" aria-hidden="true" />
            Barras 6.10 m
          </span>
          <strong className="mono text-[18px] font-black text-slate-900 block mt-0.5">
            {optimization.totalBarras610}
          </strong>
          <span className="text-[10.5px] text-slate-500 mono">
            {optimization.perfilesMarco.length} perfiles de marco
          </span>
        </div>

        <div className="p-2.5 rounded-xl bg-slate-50 border border-sky-200">
          <span className="block text-[10.5px] font-extrabold uppercase text-sky-700">
            Cortes aprovechados
          </span>
          <strong className="mono text-[18px] font-black text-slate-900 block mt-0.5">
            {optimization.totalCortesAprovechadosM.toFixed(2)} m
          </strong>
          <span className="text-[10.5px] text-slate-500 mono">
            {optimization.totalCortesCount} cortes ({optimization.totalCortesAprovechadosCm.toFixed(1)} cm)
          </span>
        </div>

        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-300">
          <span className="flex items-center gap-1 text-[10.5px] font-extrabold uppercase text-emerald-800">
            <Recycle className="w-3 h-3" aria-hidden="true" />
            Retazo útil resultante
          </span>
          <strong className="mono text-[18px] font-black text-emerald-900 block mt-0.5">
            {optimization.totalRetazoUtilCm.toFixed(1)} cm
          </strong>
          <span className="text-[10.5px] text-emerald-800 mono font-bold">
            {optimization.totalRetazoUtilM.toFixed(2)} m · {optimization.retazosUtilesCount}{' '}
            {optimization.retazosUtilesCount === 1 ? 'pieza útil' : 'piezas útiles'} (&ge;{' '}
            {optimization.umbralRetazoUtilCm} cm)
          </span>
        </div>

        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
          <span className="flex items-center gap-1 text-[10.5px] font-extrabold uppercase text-rose-700">
            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
            Merma (&lt; {optimization.umbralRetazoUtilCm} cm)
          </span>
          <strong className="mono text-[18px] font-black text-rose-900 block mt-0.5">
            {optimization.totalMermaCm.toFixed(1)} cm
          </strong>
          <span className="text-[10.5px] text-rose-700 mono">
            {optimization.totalMermaM.toFixed(2)} m chatarra
          </span>
        </div>
      </div>

      {/* Per-profile bars & cut/offcut breakdown */}
      <div className="flex flex-col gap-2.5">
        {optimization.perfilesMarco.map((perfil) => (
          <div
            key={`${perfil.codigo}_${perfil.perfilId}`}
            data-marco-l3-profile={perfil.codigo}
            className="rounded-xl border border-slate-300 bg-white p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="px-2 py-0.5 rounded-md bg-blue-100 border border-blue-300 text-blue-900 mono text-[11px] font-black">
                  {perfil.codigo}
                </span>
                <strong className="text-[13.5px] font-extrabold text-slate-900">
                  {perfil.nombre}
                </strong>
                <span className="text-[11px] text-slate-500 mono">
                  · {perfil.totalCortesCm.toFixed(1)} cm aprovechados ({perfil.aprovechamientoPct}%)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold mono">
                <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-300 text-slate-800">
                  {perfil.barras610} barra{perfil.barras610 === 1 ? '' : 's'} × 6.10 m
                </span>
                {perfil.retazoUtilTotalCm > 0 ? (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 border border-emerald-300 text-emerald-900">
                    Retazo útil: {perfil.retazoUtilTotalCm.toFixed(1)} cm
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-md bg-rose-100 border border-rose-300 text-rose-900">
                    Merma: {perfil.mermaTotalCm.toFixed(1)} cm
                  </span>
                )}
              </div>
            </div>

            {/* Visual 6.10m bar strips */}
            <div className="flex flex-col gap-2">
              {perfil.barras.map((barra, bIdx) => {
                const isRetazoUtil = !barra.esMerma && barra.sobranteCm >= optimization.umbralRetazoUtilCm;
                return (
                  <div
                    key={barra.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-slate-700 mb-1.5">
                      <span>
                        Barra #{bIdx + 1} ({(barra.largoTotalCm / 100).toFixed(2)} m) ·{' '}
                        {barra.cortes.length} {barra.cortes.length === 1 ? 'corte' : 'cortes'}
                      </span>
                      <span className="mono">
                        Cortes: <strong className="text-blue-800">{barra.usadoCm.toFixed(1)} cm</strong>{' '}
                        ·{' '}
                        {isRetazoUtil ? (
                          <strong className="text-emerald-700">
                            Retazo útil: {barra.sobranteCm.toFixed(1)} cm ({(barra.sobranteCm / 100).toFixed(2)} m)
                          </strong>
                        ) : (
                          <strong className="text-rose-700">
                            Merma: {barra.sobranteCm.toFixed(1)} cm
                          </strong>
                        )}
                      </span>
                    </div>

                    <div className="w-full h-7 rounded-md border border-slate-300 bg-slate-100 overflow-hidden flex">
                      {barra.cortes.map((c, cIdx) => {
                        const pct = Math.max(
                          6,
                          (c.medidaCm / Math.max(1, barra.largoTotalCm)) * 100
                        );
                        return (
                          <div
                            key={`${barra.id}-c-${cIdx}`}
                            title={`${c.nombre}: ${c.medidaCm.toFixed(1)} cm (${Math.round(c.medidaCm * 10)} mm)`}
                            style={{
                              width: `${pct}%`,
                              backgroundColor: CUT_BAR_COLORS[cIdx % CUT_BAR_COLORS.length],
                            }}
                            className="h-full border-r border-white/80 flex items-center justify-center text-white text-[10px] font-extrabold mono px-1 truncate"
                          >
                            {c.medidaCm.toFixed(1)} cm
                          </div>
                        );
                      })}
                      {barra.sobranteCm > 0 && (
                        <div
                          title={`${isRetazoUtil ? 'Retazo útil' : 'Merma'}: ${barra.sobranteCm.toFixed(1)} cm`}
                          style={{
                            width: `${Math.max(
                              5,
                              (barra.sobranteCm / Math.max(1, barra.largoTotalCm)) * 100
                            )}%`,
                          }}
                          className={`h-full flex items-center justify-center text-[10px] font-extrabold mono px-1 truncate border-l border-dashed ${
                            isRetazoUtil
                              ? 'bg-emerald-100 text-emerald-900 border-emerald-500'
                              : 'bg-rose-100 text-rose-900 border-rose-400'
                          }`}
                        >
                          {barra.sobranteCm >= 14
                            ? `${isRetazoUtil ? 'Retazo útil ' : 'Merma '}${barra.sobranteCm.toFixed(1)} cm`
                            : ''}
                        </div>
                      )}
                    </div>

                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10.5px] text-slate-600">
                      {barra.cortes.map((c, cIdx) => (
                        <span
                          key={`${barra.id}-lbl-${cIdx}`}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border border-slate-200 mono font-bold text-slate-700"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor: CUT_BAR_COLORS[cIdx % CUT_BAR_COLORS.length],
                            }}
                          />
                          {c.nombre.split('·')[0].trim()}: {c.medidaCm.toFixed(1)} cm
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
