import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { PerfilCatalogoId } from '../utils/alumineroLogic';
import {
  buildTramos610AcomodadosCards,
  OptimizacionTramos1DResult,
  Tramo610VisualCard,
} from '../utils/modulacionLogic';
import { PerfilSectionSvg } from './PerfilSectionSvg';

interface Tramos610AcomodadosSectionProps {
  id?: string;
  optimizacion: OptimizacionTramos1DResult;
  acabadoByPerfil?: Partial<Record<PerfilCatalogoId, string>>;
  defaultAcabado?: string;
  compact?: boolean;
  getPerfilFotoUrl?: (card: Tramo610VisualCard) => string | undefined;
  cleanCodigo?: (codigo: string) => string;
  onSelectPerfil?: (card: Tramo610VisualCard, fotoRealUrl?: string) => void;
}

export const Tramos610AcomodadosSection: React.FC<Tramos610AcomodadosSectionProps> = ({
  id = 'tramos-610-acomodados-section',
  optimizacion,
  acabadoByPerfil,
  defaultAcabado = 'Natural',
  compact = false,
  getPerfilFotoUrl,
  cleanCodigo,
  onSelectPerfil,
}) => {
  const cards = buildTramos610AcomodadosCards(optimizacion, {
    acabadoByPerfil,
    defaultAcabado,
  });

  if (cards.length === 0) return null;

  const totalBarras = cards.reduce((acc, c) => acc + c.barrasCount, 0);

  return (
    <section
      id={id}
      aria-label="Tramos de 6.10 ya acomodados"
      className={`${compact ? 'mt-3 pt-3' : 'mt-2 pt-3'} w-full min-w-0 flex flex-col gap-3`}
      style={{
        borderTop: '1px solid #cbd5e1',
      }}
    >
      {/* Encabezado destacado con insignia */}
      <div className="flex flex-wrap items-center justify-between gap-2 w-full min-w-0">
        <div
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl max-w-full"
          style={{
            backgroundColor: '#ecfdf5',
            border: '1px solid #6ee7b7',
            color: '#064e3b',
          }}
        >
          <CheckCircle2
            className="w-4 h-4 shrink-0"
            style={{ color: '#059669' }}
            aria-hidden="true"
          />
          <h3
            className="m-0 text-[13.5px] sm:text-[14.5px] font-extrabold tracking-tight leading-snug"
            style={{ color: '#064e3b' }}
          >
            ✓ Tramos de 6.10 ya acomodados
          </h3>
        </div>
        <span
          className="px-2.5 py-1 rounded-lg mono text-[11.5px] font-extrabold inline-flex flex-wrap items-center gap-x-1.5"
          style={{
            backgroundColor: '#f1f5f9',
            border: '1px solid #cbd5e1',
            color: '#1e293b',
          }}
        >
          <span className="whitespace-nowrap">
            {totalBarras} {totalBarras === 1 ? 'barra' : 'barras'} de 6.10 m
          </span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">{optimizacion.aprovechamientoGlobalPct}% uso</span>
        </span>
      </div>

      {/* Tarjetas blancas limpias por código de perfil + línea + color con foto escaneada */}
      <div className="flex flex-col gap-3 w-full min-w-0">
        {cards.map((card) => {
          const fotoRealUrl = getPerfilFotoUrl ? getPerfilFotoUrl(card) : undefined;
          const displayCode = cleanCodigo ? cleanCodigo(card.codigo) : card.codigo;
          const subtitleTokens = card.subtitulo
            .split(' · ')
            .map((t) => t.trim())
            .filter(Boolean);

          return (
            <article
              key={`${card.linea || 'std'}-${card.perfilId}-${card.color || card.acabado}`}
              data-tramo-card-code={card.codigo}
              data-tramo-card-linea={card.linea || ''}
              data-tramo-card-color={card.color || card.acabado}
              data-preserve-light="true"
              className="w-full min-w-0 rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3 shadow-sm overflow-hidden"
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #cbd5e1',
                color: '#0f172a',
              }}
            >
              {/* Cabecera con foto escaneada clicable + código + línea + acabado + barras */}
              <div className="flex items-start gap-3 w-full min-w-0">
                <button
                  type="button"
                  data-preserve-light="true"
                  data-tramo-zoom-thumb={card.codigo}
                  onClick={() => onSelectPerfil?.(card, fotoRealUrl)}
                  disabled={!onSelectPerfil}
                  title={`Ampliar plano transversal de ${card.perfilNombre || displayCode}`}
                  aria-label={`Ampliar plano transversal de ${card.perfilNombre || displayCode}`}
                  className={`w-12 h-12 sm:w-14 sm:h-14 rounded-xl flex items-center justify-center p-1 shrink-0 transition-all ${
                    onSelectPerfil
                      ? 'cursor-zoom-in hover:border-blue-500 hover:ring-2 hover:ring-blue-400/35 active:scale-95'
                      : 'cursor-default'
                  }`}
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1.5px solid #cbd5e1',
                  }}
                >
                  <PerfilSectionSvg
                    perfilId={card.perfilId}
                    fotoRealUrl={fotoRealUrl}
                    size={42}
                  />
                </button>

                <div className="min-w-0 flex-1 flex flex-col gap-1">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-w-0">
                    <div className="min-w-0 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                      {onSelectPerfil ? (
                        <button
                          type="button"
                          onClick={() => onSelectPerfil(card, fotoRealUrl)}
                          className="p-0 m-0 bg-transparent border-0 text-left cursor-pointer hover:underline inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 max-w-full"
                          style={{ backgroundColor: 'transparent', color: '#0f172a' }}
                        >
                          <strong
                            className="text-[14.5px] sm:text-[15px] font-extrabold mono whitespace-nowrap"
                            style={{ color: '#0f172a' }}
                          >
                            {displayCode}
                          </strong>
                          {card.linea && (
                            <span
                              className="text-[12.5px] sm:text-[13.5px] font-bold leading-snug"
                              style={{ color: '#1e293b' }}
                            >
                              · {card.linea}
                            </span>
                          )}
                        </button>
                      ) : (
                        <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 max-w-full">
                          <strong
                            className="text-[14.5px] sm:text-[15px] font-extrabold mono whitespace-nowrap"
                            style={{ color: '#0f172a' }}
                          >
                            {displayCode}
                          </strong>
                          {card.linea && (
                            <span
                              className="text-[12.5px] sm:text-[13.5px] font-bold leading-snug"
                              style={{ color: '#1e293b' }}
                            >
                              · {card.linea}
                            </span>
                          )}
                        </span>
                      )}
                      <span
                        data-tramo-color-badge={card.color || card.acabado}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-extrabold whitespace-nowrap"
                        style={{
                          backgroundColor: '#f8fafc',
                          border: '1px solid #cbd5e1',
                          color: '#1e293b',
                        }}
                      >
                        {card.colorHex && (
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{
                              background: card.colorHex,
                              border: '1px solid #64748b',
                            }}
                            aria-hidden="true"
                          />
                        )}
                        {card.acabado}
                      </span>
                    </div>
                    <strong
                      className="text-[12.5px] sm:text-[13.5px] font-extrabold mono shrink-0 whitespace-nowrap"
                      style={{ color: '#1b7a9c' }}
                    >
                      {card.headerRight}
                    </strong>
                  </div>

                  {card.perfilNombre && (
                    <span
                      className="text-[12px] font-bold leading-snug"
                      style={{ color: '#334155' }}
                    >
                      {card.perfilNombre}
                    </span>
                  )}

                  {/* Subtítulo sin cortes de cifras/unidades */}
                  <div
                    className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] sm:text-[12px] font-semibold mono"
                    style={{ color: '#475569' }}
                  >
                    {subtitleTokens.map((tok, idx) => (
                      <React.Fragment key={`${card.codigo}-sub-${idx}`}>
                        {idx > 0 && <span aria-hidden="true">·</span>}
                        <span className="whitespace-nowrap">{tok}</span>
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              </div>

              {/* Barras gráficas proporcionales de 6.10 m */}
              <div className="flex flex-col gap-2.5 w-full min-w-0">
                {card.barras.map((barra) => (
                  <div key={barra.id} className="flex flex-col gap-1.5 w-full min-w-0">
                    <div
                      className="w-full h-8 sm:h-9 rounded-lg overflow-hidden flex items-stretch"
                      style={{
                        backgroundColor: '#e2e8f0',
                        border: '1px solid #cbd5e1',
                      }}
                      role="img"
                      aria-label={barra.resumenTexto}
                    >
                      {barra.piezas.map((pieza, pIdx) => (
                        <div
                          key={`${barra.id}-p-${pIdx}`}
                          title={`${pieza.nombre}: ${pieza.mm} mm`}
                          style={{
                            width: `${pieza.widthPct}%`,
                            backgroundColor: '#1b7a9c',
                            color: '#ffffff',
                            borderRight: '1.5px solid rgba(255, 255, 255, 0.9)',
                          }}
                          className="h-full flex items-center justify-center text-[10px] sm:text-[11px] font-extrabold mono px-0.5 overflow-hidden select-none"
                        >
                          <span className="truncate whitespace-nowrap" style={{ color: '#ffffff' }}>
                            {pieza.mm}
                          </span>
                        </div>
                      ))}
                      {barra.sobranteMm > 0 && (
                        <div
                          title={`Sobrante: ${barra.sobranteMm} mm`}
                          style={{
                            width: `${Math.max(0, barra.sobrantePct)}%`,
                            backgroundColor: '#e2e8f0',
                          }}
                          className="h-full flex-1 min-w-[4px]"
                        />
                      )}
                    </div>

                    {/* Desglose en texto debajo de la barra */}
                    <p
                      className="m-0 text-[11.5px] sm:text-[12px] font-semibold mono leading-snug"
                      style={{ color: '#334155' }}
                    >
                      {barra.resumenTexto}
                    </p>
                  </div>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
