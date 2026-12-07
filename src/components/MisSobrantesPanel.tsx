import React, { useMemo, useState } from 'react';
import {
  CATALOGO_PERFILES,
  COLORES_CONFIG,
  ColorId,
  LINEAS_CONFIG,
  LineaId,
  PerfilCatalogoId,
} from '../utils/alumineroLogic';
import type { SobranteItem, SobranteVidrioItem } from '../utils/storageHelpers';
import {
  buildSobranteAddedAlert,
  cmToMm,
  filterSobrantesPerfil,
  filterSobrantesVidrio,
  FiltroDisponibilidadInventario,
  formatMedidaDualCm,
  getNextSobrantePerfilFolio,
  getNextSobranteVidrioFolio,
  mmToCm,
  round2Safe,
} from '../utils/sobrantesWorkflow';

import {
  filterAndSortLineaIds,
  filterAndSortPerfilesCatalogo,
  WorkLineId,
} from '../utils/misLineasLogic';

interface Props {
  sobrantesPerfil: SobranteItem[];
  sobrantesVidrio: SobranteVidrioItem[];
  onAddSobrantePerfil: (item: Omit<SobranteItem, 'id' | 'fecha'>) => void;
  onUpdateSobrantePerfilQty: (id: string, cantidad: number) => void;
  onDeleteSobrantePerfil: (id: string) => void;
  onAddSobranteVidrio: (item: Omit<SobranteVidrioItem, 'id' | 'fecha'>) => void;
  onUpdateSobranteVidrioQty: (id: string, cantidad: number) => void;
  onDeleteSobranteVidrio: (id: string) => void;
  misLineas?: WorkLineId[];
  showAllLines?: boolean;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

const INV_LINEAS: LineaId[] = [
  '3',
  '2',
  '1400',
  'europea',
  'euroalum-2500',
  'euroalum-2800',
  'euroalum-3800',
  'cancel-bano',
  'puerta-abatible',
  'puerta-2',
  'puerta-europea',
  'mosq-fijo',
  'mosq-corredizo',
];

const MARCAS_SUGERIDAS = [
  'Cuprum',
  'Indalum',
  'Extrusiones Metálicas',
  'Alumer',
  'Perfileto',
  'Herralum',
  'Eurovent',
  'Otra',
];

const TIPOS_VIDRIO_SOBRANTE = [
  'Claro',
  'Templado',
  'Filtrasol',
  'Tintex Verde',
  'Laminado',
  'Esmerilado / Satinado',
  'Espejo',
  'Policarbonato / Acrílico',
];

const ACABADOS_VIDRIO_SUGERIDOS = [
  'Transparente',
  'Bronce / Humo',
  'Verde Tintex',
  'Esmerilado',
  'Reflecta',
  'Plata (Espejo)',
  'Blanco Opalino',
];

export const MisSobrantesPanel: React.FC<Props> = ({
  sobrantesPerfil,
  sobrantesVidrio,
  onAddSobrantePerfil,
  onUpdateSobrantePerfilQty,
  onDeleteSobrantePerfil,
  onAddSobranteVidrio,
  onUpdateSobranteVidrioQty,
  onDeleteSobranteVidrio,
  misLineas = [],
  showAllLines = false,
  onShowToast,
}) => {
  const sobLineasFiltradas = useMemo(
    () => filterAndSortLineaIds(INV_LINEAS, misLineas, showAllLines).items,
    [misLineas, showAllLines]
  );
  const sobPerfilesFiltrados = useMemo(
    () => filterAndSortPerfilesCatalogo(CATALOGO_PERFILES, misLineas, showAllLines).items,
    [misLineas, showAllLines]
  );
  const [subTab, setSubTab] = useState<'perfiles' | 'vidrios'>('perfiles');
  const [busqueda, setBusqueda] = useState('');
  const [disponibilidad, setDisponibilidad] =
    useState<FiltroDisponibilidadInventario>('todos');
  const [alertaEtiqueta, setAlertaEtiqueta] = useState<string | null>(null);

  // Formulario Perfiles (PR-X)
  const [pMarca, setPMarca] = useState('Cuprum');
  const [pLinea, setPLinea] = useState<LineaId>('3');
  const [pPerfilId, setPPerfilId] = useState<PerfilCatalogoId>('cabezal');
  const [pClaveNombreCustom, setPClaveNombreCustom] = useState('');
  const [pColor, setPColor] = useState<ColorId>('negro');
  const [pUnidad, setPUnidad] = useState<'cm' | 'mm'>('cm');
  const [pLargoInput, setPLargoInput] = useState('45');
  const [pCantidad, setPCantidad] = useState('1');
  const [pUbicacion, setPUbicacion] = useState('');
  const [pNota, setPNota] = useState('');

  // Formulario Vidrios (VR-X)
  const [vTipo, setVTipo] = useState('Claro');
  const [vEspesorMm, setVEspesorMm] = useState('6');
  const [vAcabado, setVAcabado] = useState('Transparente');
  const [vUnidad, setVUnidad] = useState<'cm' | 'mm'>('cm');
  const [vBaseInput, setVBaseInput] = useState('40');
  const [vAlturaInput, setVAlturaInput] = useState('35');
  const [vCantidad, setVCantidad] = useState('1');
  const [vUbicacion, setVUbicacion] = useState('');
  const [vNota, setVNota] = useState('');

  const nextPrFolio = useMemo(
    () => getNextSobrantePerfilFolio(sobrantesPerfil),
    [sobrantesPerfil]
  );
  const nextVrFolio = useMemo(
    () => getNextSobranteVidrioFolio(sobrantesVidrio),
    [sobrantesVidrio]
  );

  const perfilesFiltrados = useMemo(
    () => filterSobrantesPerfil(sobrantesPerfil, busqueda, disponibilidad),
    [sobrantesPerfil, busqueda, disponibilidad]
  );
  const vidriosFiltrados = useMemo(
    () => filterSobrantesVidrio(sobrantesVidrio, busqueda, disponibilidad),
    [sobrantesVidrio, busqueda, disponibilidad]
  );

  const stats = useMemo(() => {
    const prComp = sobrantesPerfil.filter((s) => Boolean(s.comprometidoFolio)).length;
    const vrComp = sobrantesVidrio.filter((s) => Boolean(s.comprometidoFolio)).length;
    return {
      prTotal: sobrantesPerfil.length,
      prComp,
      prDisp: sobrantesPerfil.length - prComp,
      vrTotal: sobrantesVidrio.length,
      vrComp,
      vrDisp: sobrantesVidrio.length - vrComp,
    };
  }, [sobrantesPerfil, sobrantesVidrio]);

  const handleSavePerfil = (e: React.FormEvent) => {
    e.preventDefault();
    const rawVal = Number(pLargoInput);
    if (!Number.isFinite(rawVal) || rawVal <= 0) {
      onShowToast('Ingresa un largo mayor a 0 (sin límite mínimo)');
      return;
    }
    const largoCm = pUnidad === 'mm' ? mmToCm(rawVal) : round2Safe(rawVal);
    const largoM = Math.max(0.001, Math.round((largoCm / 100) * 10000) / 10000);
    const qty = Math.max(1, Math.round(Number(pCantidad) || 1));
    const catPerfil = CATALOGO_PERFILES.find((p) => p.id === pPerfilId);
    const customTrim = pClaveNombreCustom.trim();
    const folio = nextPrFolio;
    const ubicacionTrim = pUbicacion.trim();

    onAddSobrantePerfil({
      folioEtiqueta: folio,
      marca: pMarca.trim() || 'Cuprum',
      linea: pLinea,
      perfilId: pPerfilId,
      clavePerfil: customTrim || catPerfil?.codigoRef || pPerfilId,
      perfilNombre: customTrim || catPerfil?.nombre || pPerfilId,
      color: pColor,
      largoM,
      unidadCaptura: pUnidad,
      cantidad: qty,
      ubicacionTaller: ubicacionTrim || undefined,
      nota: pNota.trim() || undefined,
    });

    const msg = buildSobranteAddedAlert(folio, ubicacionTrim);
    setAlertaEtiqueta(msg);
    onShowToast(msg, true);
    setPClaveNombreCustom('');
    setPNota('');
  };

  const handleSaveVidrio = (e: React.FormEvent) => {
    e.preventDefault();
    const rawBase = Number(vBaseInput);
    const rawAlto = Number(vAlturaInput);
    if (!Number.isFinite(rawBase) || rawBase <= 0 || !Number.isFinite(rawAlto) || rawAlto <= 0) {
      onShowToast('Ingresa Base y Altura mayores a 0 (sin límite mínimo)');
      return;
    }
    const baseCm = vUnidad === 'mm' ? mmToCm(rawBase) : round2Safe(rawBase);
    const alturaCm = vUnidad === 'mm' ? mmToCm(rawAlto) : round2Safe(rawAlto);
    const espesorMm = Math.max(1, Number(vEspesorMm) || 6);
    const qty = Math.max(1, Math.round(Number(vCantidad) || 1));
    const folio = nextVrFolio;
    const ubicacionTrim = vUbicacion.trim();

    onAddSobranteVidrio({
      folioEtiqueta: folio,
      tipo: vTipo.trim() || 'Claro',
      espesorMm,
      acabadoColor: vAcabado.trim() || 'Transparente',
      baseCm,
      alturaCm,
      unidadCaptura: vUnidad,
      cantidad: qty,
      ubicacionTaller: ubicacionTrim || undefined,
      nota: vNota.trim() || undefined,
    });

    const msg = buildSobranteAddedAlert(folio, ubicacionTrim);
    setAlertaEtiqueta(msg);
    onShowToast(msg, true);
    setVNota('');
  };

  return (
    <div
      id="inv-mis-sobrantes-panel"
      className="bg-white text-[#1E293B] border-[1.5px] border-slate-300 rounded-[18px] p-4 sm:p-5 shadow-xl"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="m-0 text-[18px] font-extrabold text-[#0B2545]">
            ♻️ Mis Sobrantes (Perfiles PR-X / Vidrios VR-X)
          </h2>
          <p className="m-0 text-[12px] text-slate-600 mt-0.5">
            Registra retazos de cualquier medida (sin límite mínimo, incluso piezas chicas para tragaluces) con etiqueta consecutiva y ubicación en taller.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 text-[11px] font-extrabold">
          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">
            Disponibles: {stats.prDisp + stats.vrDisp}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-800">
            🔒 Comprometidos: {stats.prComp + stats.vrComp}
          </span>
        </div>
      </div>

      {/* Sub-pestañas Perfiles PR-X vs Vidrios VR-X */}
      <div
        className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200 mb-4"
        role="tablist"
        aria-label="Tipo de sobrante"
      >
        <button
          type="button"
          id="btn-sobrantes-tab-perfiles"
          role="tab"
          aria-selected={subTab === 'perfiles'}
          onClick={() => setSubTab('perfiles')}
          className={`min-h-[40px] rounded-lg text-[12.5px] font-extrabold cursor-pointer transition-colors ${
            subTab === 'perfiles'
              ? 'bg-[#0B2545] text-white shadow-sm'
              : 'bg-transparent text-slate-700 hover:bg-white'
          }`}
        >
          📏 Perfiles (PR-X) · {stats.prTotal}
        </button>
        <button
          type="button"
          id="btn-sobrantes-tab-vidrios"
          role="tab"
          aria-selected={subTab === 'vidrios'}
          onClick={() => setSubTab('vidrios')}
          className={`min-h-[40px] rounded-lg text-[12.5px] font-extrabold cursor-pointer transition-colors ${
            subTab === 'vidrios'
              ? 'bg-cyan-700 text-white shadow-sm'
              : 'bg-transparent text-slate-700 hover:bg-white'
          }`}
        >
          🪟 Vidrios (VR-X) · {stats.vrTotal}
        </button>
      </div>

      {/* Alerta clara con etiqueta generada */}
      {alertaEtiqueta && (
        <div
          id="sobrante-etiqueta-alert"
          role="status"
          className="mb-4 px-3.5 py-3 rounded-xl border-2 border-emerald-500 bg-emerald-50 text-emerald-950 text-[13px] font-extrabold flex items-center justify-between gap-2 shadow-sm"
        >
          <span>{alertaEtiqueta}</span>
          <button
            type="button"
            onClick={() => setAlertaEtiqueta(null)}
            className="px-2 py-0.5 rounded-md bg-white border border-emerald-300 text-emerald-800 text-[11px] font-bold cursor-pointer shrink-0"
          >
            Entendido
          </button>
        </div>
      )}

      {/* Formulario según pestaña */}
      {subTab === 'perfiles' ? (
        <form
          id="form-sobrante-perfil"
          onSubmit={handleSavePerfil}
          className="mb-5 p-3.5 sm:p-4 rounded-2xl border border-slate-200 bg-slate-50"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="m-0 text-[13.5px] font-extrabold text-slate-900">
              + Registrar Sobrante de Perfil
            </h3>
            <span className="mono px-2.5 py-0.5 rounded-md bg-[#0B2545] text-white text-[11px] font-extrabold">
              Etiqueta siguiente: {nextPrFolio}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                Marca / Extrusor
              </label>
              <input
                id="inp-sob-perfil-marca"
                list="marcas-sobrante-list"
                value={pMarca}
                onChange={(e) => setPMarca(e.target.value)}
                placeholder="Ej. Cuprum, Indalum..."
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-[12.5px] font-semibold"
              />
              <datalist id="marcas-sobrante-list">
                {MARCAS_SUGERIDAS.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Línea</label>
              <select
                id="sel-sob-perfil-linea"
                value={pLinea}
                onChange={(e) => setPLinea(e.target.value as LineaId)}
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-[12.5px] font-semibold"
              >
                {(sobLineasFiltradas.includes(pLinea)
                  ? sobLineasFiltradas
                  : [pLinea, ...sobLineasFiltradas]
                ).map((lid) => (
                  <option key={lid} value={lid}>
                    {LINEAS_CONFIG[lid]?.nombre || lid}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                Perfil de Catálogo
              </label>
              <select
                id="sel-sob-perfil-id"
                value={pPerfilId}
                onChange={(e) => setPPerfilId(e.target.value as PerfilCatalogoId)}
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-[12.5px] font-semibold"
              >
                {(sobPerfilesFiltrados.some((p) => p.id === pPerfilId)
                  ? sobPerfilesFiltrados
                  : [
                      ...CATALOGO_PERFILES.filter((p) => p.id === pPerfilId),
                      ...sobPerfilesFiltrados,
                    ]
                ).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.codigoRef ? `${p.codigoRef} · ` : ''}
                    {p.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                Clave y nombre (opcional)
              </label>
              <input
                id="inp-sob-perfil-clave"
                type="text"
                value={pClaveNombreCustom}
                onChange={(e) => setPClaveNombreCustom(e.target.value)}
                placeholder="Ej. 9073 Cabezal Tragaluz"
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-[12.5px] font-semibold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                Acabado / Color
              </label>
              <select
                id="sel-sob-perfil-color"
                value={pColor}
                onChange={(e) => setPColor(e.target.value as ColorId)}
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-[12.5px] font-semibold"
              >
                {(Object.keys(COLORES_CONFIG) as ColorId[]).map((cid) => (
                  <option key={cid} value={cid}>
                    {COLORES_CONFIG[cid].nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-extrabold text-slate-700">
                  Largo (sin mínimo)
                </label>
                <div className="inline-flex rounded-md border border-slate-300 overflow-hidden text-[10px] font-extrabold">
                  <button
                    type="button"
                    onClick={() => setPUnidad('cm')}
                    className={`px-1.5 py-0.5 cursor-pointer ${
                      pUnidad === 'cm' ? 'bg-[#0B2545] text-white' : 'bg-white text-slate-600'
                    }`}
                  >
                    cm
                  </button>
                  <button
                    type="button"
                    onClick={() => setPUnidad('mm')}
                    className={`px-1.5 py-0.5 cursor-pointer ${
                      pUnidad === 'mm' ? 'bg-[#0B2545] text-white' : 'bg-white text-slate-600'
                    }`}
                  >
                    mm
                  </button>
                </div>
              </div>
              <input
                id="inp-sob-perfil-largo"
                type="number"
                step="0.1"
                min="0.1"
                value={pLargoInput}
                onChange={(e) => setPLargoInput(e.target.value)}
                placeholder={pUnidad === 'cm' ? 'Ej. 18 (cm)' : 'Ej. 180 (mm)'}
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 mono text-[12.5px] font-extrabold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                Cantidad (pzas)
              </label>
              <input
                id="inp-sob-perfil-cantidad"
                type="number"
                min="1"
                step="1"
                value={pCantidad}
                onChange={(e) => setPCantidad(e.target.value)}
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 mono text-[12.5px] font-extrabold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                📍 Ubicación en Taller
              </label>
              <input
                id="inp-sob-perfil-ubicacion"
                type="text"
                value={pUbicacion}
                onChange={(e) => setPUbicacion(e.target.value)}
                placeholder="Ej. Estante A · Pasillo 3"
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-[12.5px] font-semibold"
              />
            </div>
          </div>

          <div className="mt-2.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <input
              type="text"
              value={pNota}
              onChange={(e) => setPNota(e.target.value)}
              placeholder="Nota opcional (ej. corte a 45°, retazo de tragaluz)..."
              className="flex-1 min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-[12px] font-medium"
            />
            <button
              type="submit"
              id="btn-guardar-sobrante-perfil"
              className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12.5px] font-extrabold cursor-pointer shrink-0 shadow-sm"
            >
              + Guardar Sobrante ({nextPrFolio})
            </button>
          </div>
        </form>
      ) : (
        <form
          id="form-sobrante-vidrio"
          onSubmit={handleSaveVidrio}
          className="mb-5 p-3.5 sm:p-4 rounded-2xl border border-cyan-200 bg-cyan-50/40"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="m-0 text-[13.5px] font-extrabold text-slate-900">
              + Registrar Sobrante de Vidrio
            </h3>
            <span className="mono px-2.5 py-0.5 rounded-md bg-cyan-700 text-white text-[11px] font-extrabold">
              Etiqueta siguiente: {nextVrFolio}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                Tipo de Vidrio
              </label>
              <select
                id="sel-sob-vidrio-tipo"
                value={vTipo}
                onChange={(e) => setVTipo(e.target.value)}
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-[12.5px] font-semibold"
              >
                {TIPOS_VIDRIO_SOBRANTE.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                Espesor (mm)
              </label>
              <input
                id="inp-sob-vidrio-espesor"
                type="number"
                step="0.5"
                min="1"
                value={vEspesorMm}
                onChange={(e) => setVEspesorMm(e.target.value)}
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 mono text-[12.5px] font-extrabold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                Acabado / Color
              </label>
              <input
                id="inp-sob-vidrio-acabado"
                list="acabados-vidrio-list"
                value={vAcabado}
                onChange={(e) => setVAcabado(e.target.value)}
                placeholder="Ej. Transparente, Bronce..."
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-[12.5px] font-semibold"
              />
              <datalist id="acabados-vidrio-list">
                {ACABADOS_VIDRIO_SUGERIDOS.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-extrabold text-slate-700">
                  Base × Altura (sin mínimo)
                </label>
                <div className="inline-flex rounded-md border border-slate-300 overflow-hidden text-[10px] font-extrabold">
                  <button
                    type="button"
                    onClick={() => setVUnidad('cm')}
                    className={`px-1.5 py-0.5 cursor-pointer ${
                      vUnidad === 'cm' ? 'bg-cyan-700 text-white' : 'bg-white text-slate-600'
                    }`}
                  >
                    cm
                  </button>
                  <button
                    type="button"
                    onClick={() => setVUnidad('mm')}
                    className={`px-1.5 py-0.5 cursor-pointer ${
                      vUnidad === 'mm' ? 'bg-cyan-700 text-white' : 'bg-white text-slate-600'
                    }`}
                  >
                    mm
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  id="inp-sob-vidrio-base"
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={vBaseInput}
                  onChange={(e) => setVBaseInput(e.target.value)}
                  placeholder={`Base (${vUnidad})`}
                  aria-label="Base del sobrante de vidrio"
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2 mono text-[12px] font-extrabold"
                />
                <input
                  id="inp-sob-vidrio-altura"
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={vAlturaInput}
                  onChange={(e) => setVAlturaInput(e.target.value)}
                  placeholder={`Alto (${vUnidad})`}
                  aria-label="Altura del sobrante de vidrio"
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2 mono text-[12px] font-extrabold"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                Cantidad (pzas)
              </label>
              <input
                id="inp-sob-vidrio-cantidad"
                type="number"
                min="1"
                step="1"
                value={vCantidad}
                onChange={(e) => setVCantidad(e.target.value)}
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 mono text-[12.5px] font-extrabold"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                📍 Ubicación en Taller
              </label>
              <input
                id="inp-sob-vidrio-ubicacion"
                type="text"
                value={vUbicacion}
                onChange={(e) => setVUbicacion(e.target.value)}
                placeholder="Ej. Caballete B · Pasillo 2"
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-[12.5px] font-semibold"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                id="btn-guardar-sobrante-vidrio"
                className="w-full min-h-[38px] px-4 rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white text-[12.5px] font-extrabold cursor-pointer shadow-sm"
              >
                + Guardar Vidrio ({nextVrFolio})
              </button>
            </div>
          </div>

          <div className="mt-2">
            <input
              type="text"
              value={vNota}
              onChange={(e) => setVNota(e.target.value)}
              placeholder="Nota opcional (ej. retazo para tragaluz o baño)..."
              className="w-full min-h-[36px] rounded-xl border border-slate-300 bg-white px-2.5 text-[12px] font-medium"
            />
          </div>
        </form>
      )}

      {/* Buscador por etiqueta, medida, perfil o pasillo + Filtro Disponibles / Comprometidos */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3">
        <input
          id="inp-sobrantes-buscador"
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por etiqueta (PR-4 / VR-2), medida, perfil, vidrio o pasillo..."
          className="flex-1 min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-[12.5px] font-semibold"
        />
        <div className="inline-flex flex-wrap gap-1.5" role="group" aria-label="Filtrar disponibilidad de sobrantes">
          {(
            [
              { id: 'todos', label: 'Todos' },
              { id: 'disponibles', label: 'Disponibles' },
              { id: 'comprometidos', label: '🔒 Comprometidos' },
            ] as const
          ).map((f) => {
            const active = disponibilidad === f.id;
            return (
              <button
                key={f.id}
                type="button"
                id={`btn-sobrantes-filtro-${f.id}`}
                onClick={() => setDisponibilidad(f.id)}
                className={`min-h-[38px] px-3 rounded-xl text-[11.5px] font-extrabold border cursor-pointer transition-colors ${
                  active
                    ? f.id === 'comprometidos'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-[#0B2545] text-white border-[#0B2545]'
                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Listado */}
      {subTab === 'perfiles' ? (
        perfilesFiltrados.length === 0 ? (
          <div className="py-8 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-slate-500">
            <div className="text-[13.5px] font-extrabold text-slate-700">
              {sobrantesPerfil.length === 0
                ? 'Aún no tienes sobrantes de perfiles registrados'
                : 'No hay perfiles sobrantes que coincidan con tu búsqueda o filtro'}
            </div>
            <p className="m-0 mt-1 text-[11.5px]">
              Registra tus retazos con etiqueta automática PR-X para aprovecharlos antes de cortar tramos nuevos.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {perfilesFiltrados.map((item) => {
              const largoCm = round2Safe(item.largoM * 100);
              const catPerfil = CATALOGO_PERFILES.find((p) => p.id === item.perfilId);
              const displayNombre = item.perfilNombre || catPerfil?.nombre || item.perfilId;
              const isLocked = Boolean(item.comprometidoFolio);
              return (
                <article
                  key={item.id}
                  data-sobrante-folio={item.folioEtiqueta || item.id}
                  className={`rounded-2xl border p-3.5 flex flex-col gap-2 ${
                    isLocked
                      ? 'border-amber-300 bg-amber-50/60'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mono px-2.5 py-0.5 rounded-lg bg-[#0B2545] text-white text-[12px] font-extrabold">
                        {item.folioEtiqueta || 'PR-?'}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white border border-slate-300 text-slate-700 text-[11px] font-bold">
                        {item.marca || 'Sin marca'} · {LINEAS_CONFIG[item.linea]?.nombre || item.linea}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-800 text-[10.5px] font-extrabold">
                        {COLORES_CONFIG[item.color]?.nombre || item.color}
                      </span>
                    </div>
                    <span className="mono text-[12.5px] font-extrabold text-blue-800">
                      {formatMedidaDualCm(largoCm)}
                    </span>
                  </div>

                  <div className="text-[13.5px] font-extrabold text-slate-900">
                    {item.clavePerfil && item.clavePerfil !== displayNombre ? (
                      <span className="mono text-slate-500 mr-1.5">{item.clavePerfil}</span>
                    ) : null}
                    {displayNombre}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-semibold text-slate-600">
                    <span>
                      📍 Ubicación:{' '}
                      <strong className="text-slate-800">
                        {item.ubicacionTaller || 'Taller general'}
                      </strong>
                    </span>
                    {item.nota && <span className="text-slate-500">· {item.nota}</span>}
                  </div>

                  {isLocked && (
                    <div
                      data-comprometido-badge="true"
                      className="px-2.5 py-1.5 rounded-xl bg-amber-100 border border-amber-400 text-amber-950 text-[11.5px] font-extrabold"
                    >
                      🔒 Comprometido en Cotización #{item.comprometidoFolio}
                      {item.comprometidoCliente ? ` (${item.comprometidoCliente})` : ''}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/80">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateSobrantePerfilQty(item.id, Math.max(1, item.cantidad - 1))}
                        className="w-7 h-7 rounded-lg border border-slate-300 bg-white font-extrabold text-slate-800 cursor-pointer"
                        aria-label="Disminuir cantidad"
                      >
                        −
                      </button>
                      <span className="mono text-[12.5px] font-extrabold text-slate-900 px-1.5">
                        {item.cantidad} pza(s)
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateSobrantePerfilQty(item.id, item.cantidad + 1)}
                        className="w-7 h-7 rounded-lg border border-slate-300 bg-white font-extrabold text-slate-800 cursor-pointer"
                        aria-label="Aumentar cantidad"
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteSobrantePerfil(item.id)}
                      className="px-2.5 py-1 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-[11px] font-extrabold cursor-pointer"
                    >
                      Eliminar
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : vidriosFiltrados.length === 0 ? (
        <div className="py-8 text-center rounded-2xl border border-dashed border-cyan-300 bg-cyan-50/30 text-slate-500">
          <div className="text-[13.5px] font-extrabold text-slate-700">
            {sobrantesVidrio.length === 0
              ? 'Aún no tienes sobrantes de vidrio registrados'
              : 'No hay vidrios sobrantes que coincidan con tu búsqueda o filtro'}
          </div>
          <p className="m-0 mt-1 text-[11.5px]">
            Registra cualquier recorte (incluso piezas pequeñas para tragaluces) con etiqueta VR-X y ubicación.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {vidriosFiltrados.map((item) => {
            const isLocked = Boolean(item.comprometidoFolio);
            return (
              <article
                key={item.id}
                data-sobrante-folio={item.folioEtiqueta}
                className={`rounded-2xl border p-3.5 flex flex-col gap-2 ${
                  isLocked
                    ? 'border-amber-300 bg-amber-50/60'
                    : 'border-cyan-200 bg-cyan-50/30'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mono px-2.5 py-0.5 rounded-lg bg-cyan-700 text-white text-[12px] font-extrabold">
                      {item.folioEtiqueta}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-white border border-cyan-200 text-cyan-900 text-[11px] font-extrabold">
                      {item.tipo} · {item.espesorMm} mm
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10.5px] font-bold">
                      {item.acabadoColor}
                    </span>
                  </div>
                  <span className="mono text-[12.5px] font-extrabold text-cyan-900">
                    {item.baseCm} × {item.alturaCm} cm ({cmToMm(item.baseCm)}×{cmToMm(item.alturaCm)} mm)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-semibold text-slate-600">
                  <span>
                    📍 Ubicación:{' '}
                    <strong className="text-slate-800">
                      {item.ubicacionTaller || 'Taller general'}
                    </strong>
                  </span>
                  {item.nota && <span className="text-slate-500">· {item.nota}</span>}
                </div>

                {isLocked && (
                  <div
                    data-comprometido-badge="true"
                    className="px-2.5 py-1.5 rounded-xl bg-amber-100 border border-amber-400 text-amber-950 text-[11.5px] font-extrabold"
                  >
                    🔒 Comprometido en Cotización #{item.comprometidoFolio}
                    {item.comprometidoCliente ? ` (${item.comprometidoCliente})` : ''}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-cyan-200/70">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onUpdateSobranteVidrioQty(item.id, Math.max(1, item.cantidad - 1))}
                      className="w-7 h-7 rounded-lg border border-slate-300 bg-white font-extrabold text-slate-800 cursor-pointer"
                      aria-label="Disminuir cantidad de vidrio"
                    >
                      −
                    </button>
                    <span className="mono text-[12.5px] font-extrabold text-slate-900 px-1.5">
                      {item.cantidad} pza(s)
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateSobranteVidrioQty(item.id, item.cantidad + 1)}
                      className="w-7 h-7 rounded-lg border border-slate-300 bg-white font-extrabold text-slate-800 cursor-pointer"
                      aria-label="Aumentar cantidad de vidrio"
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteSobranteVidrio(item.id)}
                    className="px-2.5 py-1 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-[11px] font-extrabold cursor-pointer"
                  >
                    Eliminar
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
