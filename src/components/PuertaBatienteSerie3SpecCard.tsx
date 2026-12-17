import React from 'react';
import {
  PUERTA_BATIENTE_SERIE_3_PERFILES,
  PUERTA_BATIENTE_SERIE_3_SERIE_LABEL,
} from '../utils/extrusionesNacionalData';
import { PerfilSectionSvg } from './PerfilSectionSvg';

interface PuertaBatienteSerie3SpecCardProps {
  tone?: 'light' | 'dark';
  compact?: boolean;
  includeIntermedioActive?: boolean;
  divisionOrientacion?: 'horizontal' | 'vertical';
  idPrefix?: string;
}

/**
 * Ficha técnica oficial de "Línea y Serie → Puerta Batiente Nacional Serie 3""
 * (Extrusiones Metálicas · tramo estándar 6.10 m).
 * Muestra exclusivamente los 4 perfiles oficiales (8550, 9236, 7842 y 9082)
 * con medidas exactas en pulgadas y milímetros, función y cortes transversales SVG.
 */
export const PuertaBatienteSerie3SpecCard: React.FC<PuertaBatienteSerie3SpecCardProps> = ({
  tone = 'light',
  compact = false,
  includeIntermedioActive,
  divisionOrientacion = 'horizontal',
  idPrefix = 'puerta-s3-ficha',
}) => {
  const isDark = tone === 'dark';

  return (
    <div
      id={idPrefix}
      data-serie-ficha="puerta-batiente-serie-3"
      className={`rounded-2xl border p-3 sm:p-3.5 ${
        isDark
          ? 'border-sky-400/40 bg-[#0B1E3B]/95 text-slate-100'
          : 'border-blue-300 bg-white text-slate-900 shadow-xs'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`text-[10.5px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md ${
                isDark
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/40'
                  : 'bg-blue-600 text-white'
              }`}
            >
              Línea y Serie
            </span>
            <h4
              className={`m-0 text-[13px] sm:text-[13.5px] font-extrabold leading-tight ${
                isDark ? 'text-white' : 'text-blue-950'
              }`}
            >
              {PUERTA_BATIENTE_SERIE_3_SERIE_LABEL}
            </h4>
          </div>
          <p
            className={`m-0 mt-0.5 text-[11px] font-semibold ${
              isDark ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            Extrusiones Metálicas · Exclusivamente 4 perfiles oficiales · Tramo estándar 6.10 m
          </p>
        </div>
        <span
          className={`mono text-[10.5px] font-extrabold px-2.5 py-0.5 rounded-lg border shrink-0 ${
            isDark
              ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100'
              : 'border-emerald-600 bg-emerald-700 text-white'
          }`}
        >
          8550 · 9236 · 7842 · 9082
        </span>
      </div>

      <div
        className={`grid gap-2 ${
          compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
        }`}
      >
        {PUERTA_BATIENTE_SERIE_3_PERFILES.map((perfil) => {
          const isIntermedio = perfil.clave === '9082';
          const intermedioHighlight = isIntermedio && includeIntermedioActive === true;
          return (
            <div
              key={perfil.clave}
              data-serie3-perfil-clave={perfil.clave}
              className={`rounded-xl border p-2.5 flex items-start gap-2.5 transition-colors ${
                intermedioHighlight
                  ? isDark
                    ? 'border-emerald-400/70 bg-emerald-950/35'
                    : 'border-emerald-500 bg-emerald-50/70'
                  : isDark
                    ? 'border-slate-700/90 bg-slate-900/70'
                    : 'border-slate-200 bg-white'
              }`}
            >
              <div
                data-preserve-light="true"
                className="shrink-0 rounded-lg border border-slate-300 bg-white p-1 shadow-2xs"
              >
                <PerfilSectionSvg
                  perfilId={perfil.perfilId}
                  size={compact ? 56 : 64}
                />
              </div>

              <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`mono text-[12px] font-black tabular-nums ${
                      isDark ? 'text-sky-300' : 'text-blue-700'
                    }`}
                  >
                    {perfil.clave}
                  </span>
                  <span
                    className={`mono text-[10px] font-bold ${
                      isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    {perfil.largoTramo}
                  </span>
                </div>

                <div
                  className={`text-[12px] font-extrabold leading-tight ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {perfil.nombre}
                </div>

                <div
                  className={`mono text-[10.5px] font-bold leading-snug tabular-nums ${
                    isDark ? 'text-amber-200' : 'text-slate-800'
                  }`}
                >
                  {perfil.dimensionesResumen}
                </div>

                <p
                  className={`m-0 text-[10.5px] leading-snug ${
                    isDark ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  {perfil.funcion}
                </p>

                {isIntermedio && includeIntermedioActive !== undefined && (
                  <div
                    className={`mt-0.5 text-[10px] font-extrabold ${
                      includeIntermedioActive
                        ? isDark
                          ? 'text-emerald-300'
                          : 'text-emerald-700'
                        : isDark
                          ? 'text-slate-400'
                          : 'text-slate-500'
                    }`}
                  >
                    {includeIntermedioActive
                      ? `✓ Activo en cortes (${divisionOrientacion === 'vertical' ? 'división vertical' : 'división horizontal'})`
                      : 'Opcional · se activa al seccionar la puerta'}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
