import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Recycle, Scissors, Sparkles } from 'lucide-react';
import { SobrantesQuoteAnalysis } from '../utils/sobrantesMatcher';

interface SobrantesSugerenciasSectionProps {
  analysis: SobrantesQuoteAnalysis;
}

export const SobrantesSugerenciasSection: React.FC<SobrantesSugerenciasSectionProps> = ({
  analysis,
}) => {
  const [expanded, setExpanded] = useState(true);
  const hasMatches = analysis.sugerencias.length > 0;

  const modCount = analysis.modulacionPartidasAnalizadas ?? 0;
  const cotCount = analysis.cotizacionPartidasAnalizadas ?? analysis.partidasAnalizadas;

  const fuenteTexto =
    analysis.fuenteAnalizada === 'cotizacion_y_modulacion'
      ? modCount > 0
        ? `Analizando ${modCount} partida(s) seleccionada(s) en modulación y ${cotCount} en cotización`
        : `Analizando ${analysis.partidasAnalizadas} partida(s) de tu cotización actual y esta modulación`
      : analysis.fuenteAnalizada === 'cotizacion'
      ? `Analizando ${analysis.partidasAnalizadas} partida(s) de tu cotización actual`
      : modCount > 0
      ? `Analizando ${modCount} partida(s) seleccionada(s) en modulación`
      : 'Analizando las piezas de la modulación actual';

  return (
    <section
      id="mod-sobrantes-sugerencias-section"
      aria-labelledby="mod-sobrantes-sugerencias-title"
      className={`rounded-2xl border-2 overflow-hidden transition-colors ${
        hasMatches
          ? 'border-emerald-400 dark:border-emerald-500/60 bg-gradient-to-b from-emerald-50 to-white dark:from-emerald-950/50 dark:to-[#0f172a]'
          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0f172a]'
      }`}
    >
      <div className="px-3.5 py-3 flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              hasMatches
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-600 dark:bg-slate-700 text-white'
            }`}
          >
            <Recycle className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3
                id="mod-sobrantes-sugerencias-title"
                className="text-[13.5px] sm:text-[14px] font-black text-slate-900 dark:text-white leading-snug"
              >
                Aprovechamiento de Sobrantes en Inventario
              </h3>
              {hasMatches && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-700 text-white text-[10.5px] font-extrabold shrink-0 whitespace-nowrap">
                  <Sparkles className="w-3 h-3 shrink-0" />
                  {analysis.totalPiezasSugeridas} pieza(s) sugeridas
                </span>
              )}
            </div>
            <p className="text-[11.5px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
              {fuenteTexto} · {analysis.totalSobrantesInventario} retazo(s) en inventario.
            </p>
          </div>
        </div>

        {hasMatches && (
          <button
            id="btn-toggle-sobrantes-sugerencias"
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-label={
              expanded
                ? 'Ocultar sugerencias de sobrantes'
                : 'Mostrar sugerencias de sobrantes'
            }
            className="px-2.5 py-1.5 rounded-xl bg-[#0B2545] hover:bg-[#133C6D] text-white text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <span>{expanded ? 'Ocultar' : 'Ver detalle'}</span>
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>

      {hasMatches ? (
        <div className="px-3.5 pb-3.5 flex flex-col gap-2.5">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-white border border-slate-300 px-2.5 py-2">
              <span className="block text-[10px] font-bold uppercase text-slate-600 leading-tight">
                Retazos útiles
              </span>
              <strong className="mono text-[16px] font-black text-slate-900">
                {analysis.totalTramosInventarioUsados}
              </strong>
            </div>
            <div className="rounded-xl bg-white border border-slate-300 px-2.5 py-2">
              <span className="block text-[10px] font-bold uppercase text-slate-600 leading-tight">
                Piezas cubiertas
              </span>
              <strong className="mono text-[16px] font-black text-slate-900">
                {analysis.totalPiezasSugeridas}
              </strong>
            </div>
            <div className="rounded-xl bg-white border border-slate-300 px-2.5 py-2">
              <span className="block text-[10px] font-bold uppercase text-slate-600 leading-tight">
                Material ahorrado
              </span>
              <strong className="mono text-[16px] font-black text-slate-900">
                {analysis.totalMetrosAhorrados.toFixed(2)} m
              </strong>
            </div>
          </div>

          {expanded && (
            <div className="flex flex-col gap-2.5">
              {analysis.sugerencias.map((sug) => (
                <div
                  key={sug.sobranteId}
                  data-testid={`sobrante-sugerencia-${sug.sobranteId}`}
                  className="rounded-xl border border-slate-300 bg-white p-3 flex flex-col gap-2 shadow-xs min-w-0"
                >
                  <div className="flex flex-col gap-1.5 min-w-0">
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <strong className="text-[13.5px] font-black text-slate-900 leading-snug break-words min-w-0 flex-1">
                        {sug.perfilNombre}
                      </strong>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-300 text-slate-900 text-[10.5px] font-extrabold shrink-0 whitespace-nowrap">
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-slate-500 shrink-0"
                          style={{ background: sug.colorSwatch }}
                        />
                        {sug.colorNombre}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-700 text-white font-extrabold whitespace-nowrap">
                        {sug.lineaNombre}
                      </span>
                      <span className="mono px-2 py-0.5 rounded-md bg-[#0B2545] text-white font-extrabold whitespace-nowrap">
                        Retazo {sug.largoSobranteM.toFixed(2)} m ({sug.largoSobranteCm} cm)
                      </span>
                      <span className="mono text-slate-700 font-bold whitespace-nowrap">
                        Usa {sug.tramosInventarioUsados} de {sug.tramosInventarioDisponibles} en bodega
                      </span>
                    </div>
                  </div>

                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 flex flex-col gap-1.5">
                    <span className="text-[10.5px] font-extrabold uppercase tracking-wide text-slate-700 flex items-center gap-1.5">
                      <Scissors className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                      Piezas que puedes sacar de este sobrante:
                    </span>
                    <ul className="flex flex-col gap-1.5">
                      {sug.piezasDetalle.map((pieza, pIdx) => (
                        <li
                          key={`${sug.sobranteId}-p-${pIdx}`}
                          className="flex flex-col gap-1 text-[11.5px] bg-white border border-slate-300 rounded-lg px-2.5 py-2 min-w-0"
                        >
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9.5px] font-extrabold uppercase shrink-0 whitespace-nowrap text-white ${
                                pieza.fuente === 'cotizacion'
                                  ? 'bg-blue-700'
                                  : 'bg-indigo-700'
                              }`}
                            >
                              {pieza.fuente === 'cotizacion' ? 'Cotización' : 'Modulación'}
                            </span>
                            <span className="font-bold text-slate-800 break-words min-w-0">
                              {pieza.origen}
                            </span>
                          </div>
                          <span className="mono text-[12px] font-black text-slate-900">
                            {pieza.pzasAsignadas} pza(s) × {pieza.medidaCm.toFixed(1)} cm ({pieza.angulo})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] pt-0.5">
                    <span className="mono px-2 py-0.5 rounded-md bg-emerald-700 text-white font-extrabold">
                      Aprovechamiento: {sug.aprovechamientoPct}% · Ahorras {sug.metrosAhorrados.toFixed(2)} m
                    </span>
                    <span className="mono text-slate-700 font-bold">
                      Restante aprox.: {sug.sobranteRestantePromedioCm.toFixed(1)} cm
                    </span>
                  </div>
                  {sug.nota && (
                    <span className="text-[11px] text-slate-600 italic">
                      Nota inventario: {sug.nota}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="px-3.5 pb-3">
          <div className="rounded-xl bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-700 px-3 py-2 text-[11.5px] text-slate-700 dark:text-slate-200 leading-snug">
            {analysis.totalSobrantesInventario === 0 ? (
              <span>
                Aún no tienes sobrantes registrados en <strong className="text-slate-900 dark:text-white">Mi Inventario</strong>. Cuando guardes retazos útiles, aquí te sugeriremos qué piezas de tu cotización pueden cortarse sin abrir barras nuevas de 6.10 m.
              </span>
            ) : (
              <span>
                Se revisaron <strong className="text-slate-900 dark:text-white">{analysis.totalSobrantesInventario}</strong> sobrante(s) en inventario, pero ninguno coincide en perfil, color y largo suficiente para cubrir las piezas actuales.
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
