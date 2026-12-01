import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Copy, KeyRound, MapPin, Plus, Store, ToggleLeft, ToggleRight } from 'lucide-react';
import {
  ESTADOS_MEXICO,
  formatEstadoMunicipio,
  inferEstadoFromUbicacion,
  normalizeEstadoMexico,
  TODO_MEXICO_FILTER,
} from '../utils/alumineroLogic';
import {
  generateProveedorCode,
  normalizeProveedorCode,
  saveProveedorRecord,
  subscribeProveedores,
  SUPPLIER_CATALOG_BRANDS,
  type ProveedorRegistro,
} from '../utils/proveedoresService';

interface Props {
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

export const AdminProveedoresTab: React.FC<Props> = ({ onShowToast }) => {
  const [proveedores, setProveedores] = useState<ProveedorRegistro[]>([]);
  const [nombreComercial, setNombreComercial] = useState('');
  const [contacto, setContacto] = useState('');
  const [telefono, setTelefono] = useState('');
  const [estado, setEstado] = useState('');
  const [ciudad, setCiudad] = useState('');
  const [marcas, setMarcas] = useState<string[]>(['Herralum', 'Alumer']);
  const [codigoUnico, setCodigoUnico] = useState<string>(() => generateProveedorCode('ALU'));
  const [estadoFilter, setEstadoFilter] = useState<string>(TODO_MEXICO_FILTER);
  const [saving, setSaving] = useState(false);

  const filteredProveedores = useMemo(() => {
    if (estadoFilter === TODO_MEXICO_FILTER) return proveedores;
    return proveedores.filter((p) => {
      const st = normalizeEstadoMexico(p.estado) || inferEstadoFromUbicacion(p.ciudad);
      return st === estadoFilter;
    });
  }, [proveedores, estadoFilter]);

  useEffect(() => {
    const unsub = subscribeProveedores((list) => {
      setProveedores(list);
    });
    return () => unsub();
  }, []);

  const toggleMarca = (m: string) => {
    setMarcas((prev) =>
      prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]
    );
  };

  const handleCreateProveedor = async (e: React.FormEvent) => {
    e.preventDefault();
    const nombre = nombreComercial.trim();
    if (nombre.length < 2) {
      onShowToast('Ingresa el nombre comercial del proveedor.');
      return;
    }
    const code = normalizeProveedorCode(codigoUnico) || generateProveedorCode(nombre);
    if (proveedores.some((p) => normalizeProveedorCode(p.codigoUnico) === code)) {
      onShowToast(`El código ${code} ya existe. Genera otro código único.`);
      return;
    }

    setSaving(true);
    try {
      const now = Date.now();
      const cleanEstado = normalizeEstadoMexico(estado);
      const cleanMuni = ciudad.trim();
      const res = await saveProveedorRecord({
        id: `prov-${now}-${Math.random().toString(36).slice(2, 6)}`,
        codigoUnico: code,
        nombreComercial: nombre,
        contacto: contacto.trim(),
        telefono: telefono.trim(),
        estado: cleanEstado,
        municipio: cleanMuni,
        ciudad: formatEstadoMunicipio(cleanEstado, cleanMuni) || cleanMuni,
        marcas: marcas.length > 0 ? marcas : ['Alumer'],
        activo: true,
        clabeSpei: '',
        banco: '',
        titularCuenta: nombre,
        enlacePago: '',
        notasCobro: '',
        preciosCatalogo: [],
        createdAt: now,
        updatedAt: now,
      });
      setNombreComercial('');
      setContacto('');
      setTelefono('');
      setEstado('');
      setCiudad('');
      setCodigoUnico(generateProveedorCode('ALU'));
      onShowToast(
        res.warning || `Proveedor "${res.proveedor.nombreComercial}" creado · Código: ${res.proveedor.codigoUnico}`,
        !res.warning
      );
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Error al registrar proveedor');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActivo = async (prov: ProveedorRegistro) => {
    try {
      const res = await saveProveedorRecord({
        ...prov,
        activo: !prov.activo,
      });
      onShowToast(
        res.warning ||
          `${prov.nombreComercial} marcado como ${!prov.activo ? 'Activo' : 'Inactivo'}`,
        !res.warning
      );
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Error al actualizar estado');
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      onShowToast(`Código de proveedor ${code} copiado`, true);
    } catch {
      onShowToast(`Código: ${code}`);
    }
  };

  return (
    <div id="admin-panel-proveedores" className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
      {/* Formulario de alta y generación de Código Único */}
      <form
        onSubmit={handleCreateProveedor}
        className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-4 sm:p-6 shadow-md flex flex-col gap-3.5"
      >
        <div>
          <h2 className="m-0 text-[18px] font-extrabold text-white flex items-center gap-2">
            <Store className="w-5 h-5 text-emerald-400" aria-hidden="true" />
            <span>Alta de Proveedor y Código Único</span>
          </h2>
          <p className="m-0 mt-1 text-[12px] text-slate-300 leading-relaxed">
            Registra distribuidores de perfiles y herrajes para que entren al <strong>Portal de Proveedores</strong> con su código único, carguen precios oficiales y reciban pedidos de usuarios con Licencia Vitalicia.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11.5px] font-bold text-slate-300 mb-1">
              Nombre Comercial del Proveedor *
            </label>
            <input
              id="admin-prov-nombre"
              type="text"
              value={nombreComercial}
              onChange={(e) => {
                setNombreComercial(e.target.value);
              }}
              placeholder="Ej. Distribuidora de Aluminio del Centro"
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
            />
          </div>

          <div>
            <label className="block text-[11.5px] font-bold text-slate-300 mb-1">
              Contacto / Vendedor
            </label>
            <input
              type="text"
              value={contacto}
              onChange={(e) => setContacto(e.target.value)}
              placeholder="Nombre del responsable"
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
            />
          </div>

          <div>
            <label className="block text-[11.5px] font-bold text-slate-300 mb-1">
              Teléfono / WhatsApp
            </label>
            <input
              type="text"
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              placeholder="Ej. 55 1234 5678"
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
            />
          </div>

          <div>
            <label
              htmlFor="admin-prov-estado"
              className="block text-[11.5px] font-bold text-slate-300 mb-1"
            >
              Estado (República Mexicana)
            </label>
            <select
              id="admin-prov-estado"
              value={estado}
              onChange={(e) => setEstado(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px] font-semibold"
            >
              <option value="">Cobertura nacional / Sin estado</option>
              {ESTADOS_MEXICO.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="admin-prov-ciudad"
              className="block text-[11.5px] font-bold text-slate-300 mb-1"
            >
              Municipio / Ciudad
            </label>
            <input
              id="admin-prov-ciudad"
              type="text"
              value={ciudad}
              onChange={(e) => setCiudad(e.target.value)}
              placeholder="Ej. Guadalajara, Cuernavaca, Monterrey..."
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11.5px] font-bold text-slate-300 mb-1.5">
            Marcas oficiales que maneja
          </label>
          <div className="flex flex-wrap gap-1.5">
            {SUPPLIER_CATALOG_BRANDS.map((m) => {
              const active = marcas.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleMarca(m)}
                  className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-extrabold cursor-pointer ${
                    active
                      ? 'bg-emerald-600 border-emerald-400 text-white'
                      : 'bg-slate-950 border-slate-700 text-slate-300'
                  }`}
                >
                  {m}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-[11.5px] font-bold text-slate-300 mb-1">
            Código Único de Proveedor
          </label>
          <div className="flex items-center gap-2">
            <input
              id="admin-prov-codigo"
              type="text"
              value={codigoUnico}
              onChange={(e) => setCodigoUnico(e.target.value.toUpperCase())}
              className="flex-1 min-h-[42px] px-3 rounded-xl border border-emerald-500/50 bg-slate-950 text-emerald-300 mono font-black text-[14px] tracking-wider uppercase"
            />
            <button
              type="button"
              onClick={() => setCodigoUnico(generateProveedorCode(nombreComercial || 'ALU'))}
              className="min-h-[42px] px-3 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-100 text-[12px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Generar</span>
            </button>
          </div>
        </div>

        <button
          type="submit"
          id="btn-admin-create-proveedor"
          disabled={saving}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[13.5px] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{saving ? 'Registrando...' : 'Crear Proveedor y Activar Código'}</span>
        </button>
      </form>

      {/* Directorio de proveedores registrados */}
      <div className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-4 sm:p-6 shadow-md flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 text-[16px] font-extrabold text-white">
            Proveedores Registrados ({filteredProveedores.length}
            {estadoFilter !== TODO_MEXICO_FILTER ? ` de ${proveedores.length}` : ''})
          </h3>
          <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-extrabold">
            {filteredProveedores.filter((p) => p.activo).length} activos
          </span>
        </div>

        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
          <select
            id="admin-prov-filter-estado"
            aria-label="Filtrar proveedores por Estado de México"
            value={estadoFilter}
            onChange={(e) => setEstadoFilter(e.target.value)}
            className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-700 bg-slate-950 text-white text-[12.5px] font-bold"
          >
            <option value={TODO_MEXICO_FILTER}>Todos los Estados (Todo México)</option>
            {ESTADOS_MEXICO.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        {filteredProveedores.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-slate-700 text-center text-[12.5px] text-slate-400">
            {proveedores.length === 0
              ? 'Aún no hay proveedores dados de alta. Crea el primero usando el formulario de la izquierda.'
              : `No hay proveedores registrados en ${estadoFilter}.`}
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 max-h-[520px] overflow-y-auto pr-1">
            {filteredProveedores.map((prov) => {
              const provEstado =
                normalizeEstadoMexico(prov.estado) || inferEstadoFromUbicacion(prov.ciudad);
              return (
              <div
                key={prov.id}
                className="p-3.5 rounded-xl border border-slate-700 bg-slate-950/70 flex flex-col gap-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-[14px] text-white">{prov.nombreComercial}</strong>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          prov.activo
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                            : 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
                        }`}
                      >
                        {prov.activo ? 'Activo' : 'Inactivo'}
                      </span>
                      {provEstado && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-500/20 text-sky-200 border border-sky-400/40">
                          {provEstado}
                        </span>
                      )}
                    </div>
                    <div className="text-[11.5px] text-slate-400 mt-0.5">
                      {[prov.ciudad, prov.contacto, prov.telefono].filter(Boolean).join(' · ') ||
                        'Sin datos de contacto adicionales'}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleToggleActivo(prov)}
                    className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {prov.activo ? (
                      <>
                        <ToggleRight className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                        <span>Desactivar</span>
                      </>
                    ) : (
                      <>
                        <ToggleLeft className="w-4 h-4 text-slate-400" aria-hidden="true" />
                        <span>Activar</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className="mono px-2.5 py-1 rounded-lg bg-emerald-950 border border-emerald-500/50 text-emerald-300 text-[12px] font-black tracking-wider">
                      {prov.codigoUnico}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyCode(prov.codigoUnico)}
                      className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" aria-hidden="true" />
                      <span>Copiar Código</span>
                    </button>
                  </div>
                  <div className="text-[11px] text-slate-400 flex items-center gap-2">
                    <span>{prov.preciosCatalogo?.length || 0} claves con precio</span>
                    {prov.clabeSpei && (
                      <span className="inline-flex items-center gap-0.5 text-emerald-300 font-bold">
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        SPEI
                      </span>
                    )}
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
