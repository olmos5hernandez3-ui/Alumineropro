import React, { memo, useState } from 'react';
import { Crown, ShieldCheck } from 'lucide-react';
import {
  generatePermanentTestKey,
  normalizeDeviceIdInput,
} from '../utils/alumineroLogic';
import {
  activatePermanentCortesiaInCloud,
  type CloudSyncSnapshot,
} from '../utils/cloudSync';
import {
  saveCortesiaVitalicia,
  type AdminKeyRecord,
  type LicenciaState,
} from '../utils/storageHelpers';

export function sanitizeCortesiaDeviceIdTyping(raw: string): string {
  return String(raw || '')
    .replace(/[^a-zA-Z0-9-]/g, '')
    .toUpperCase()
    .slice(0, 48);
}

interface AdminCortesiaProSectionProps {
  currentDeviceId: string;
  activeCortesiasCount: number;
  onRecordAdminKey: (rec: AdminKeyRecord) => void;
  onActivateLic: (lic: LicenciaState) => void;
  onApplyCloudSnapshot?: (snap: CloudSyncSnapshot | null) => void;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

export const AdminCortesiaProSection: React.FC<AdminCortesiaProSectionProps> = memo(
  ({
    currentDeviceId,
    activeCortesiasCount,
    onRecordAdminKey,
    onActivateLic,
    onApplyCloudSnapshot,
    onShowToast,
  }) => {
    // Estado local 100% aislado: ningún refresco de métricas o Firestore reinicia lo que escribe el administrador.
    const [cortesiaDeviceId, setCortesiaDeviceId] = useState<string>(() =>
      sanitizeCortesiaDeviceIdTyping(currentDeviceId)
    );
    const [cortesiaNota, setCortesiaNota] = useState<string>('');
    const [isActivatingCortesia, setIsActivatingCortesia] = useState<boolean>(false);
    const [generatedKey, setGeneratedKey] = useState<string>('');
    const [statusFeedback, setStatusFeedback] = useState<{
      kind: 'success' | 'error';
      message: string;
    } | null>(null);

    const handleActivateCortesia = async () => {
      const typedClean = sanitizeCortesiaDeviceIdTyping(cortesiaDeviceId).trim();
      const cleanTarget = typedClean ? normalizeDeviceIdInput(typedClean) : '';
      if (!cleanTarget || cleanTarget.length < 3) {
        const msg = 'Escribe un ID de Equipo destino válido (letras, números y guiones, ej. ALM-XXXX).';
        setStatusFeedback({ kind: 'error', message: msg });
        onShowToast(msg);
        return;
      }

      setIsActivatingCortesia(true);
      setStatusFeedback(null);

      try {
        const now = Date.now();
        const key = generatePermanentTestKey(cleanTarget);
        const planLabel = 'PRO Permanente (Prueba / Cortesía)';
        const cleanNota = cortesiaNota.trim() || 'Prueba interna / Cortesía';
        const isSelf = cleanTarget === currentDeviceId.trim().toUpperCase();

        // 1. Guardar en Firestore (devices/{deviceId} con plan: 'vitalicia', tipo: 'prueba_gratis', active: true, updatedAt: serverTimestamp())
        const cloudRes = await activatePermanentCortesiaInCloud({
          deviceId: cleanTarget,
          nota: cleanNota,
          key,
          planLabel,
        });

        // 2. Persistir siempre localmente el registro vitalicio / cortesía ($0 MXN)
        saveCortesiaVitalicia({
          deviceId: cleanTarget,
          plan: 'vitalicia',
          tipo: 'prueba_gratis',
          active: true,
          key,
          nota: cleanNota,
          updatedAt: now,
        });

        onRecordAdminKey({
          id: `ak-test-${now}`,
          cliente: `${cleanNota} · $0 MXN`,
          deviceId: cleanTarget,
          planLabel,
          dias: null,
          key,
          createdAt: now,
          expiresAt: null,
          tipo: 'prueba_gratis',
        });

        if (isSelf) {
          onActivateLic({
            active: true,
            plan: 'vitalicia',
            planCode: 'P',
            planLabel,
            expiresAt: null,
            activatedAt: now,
            activatedKey: key,
            adminAssigned: true,
            tipo: 'prueba_gratis',
          });
        }

        setGeneratedKey(key);
        void navigator.clipboard.writeText(key).catch(() => {});

        if (cloudRes.ok) {
          if (cloudRes.snapshot && onApplyCloudSnapshot) {
            onApplyCloudSnapshot(cloudRes.snapshot);
          }
          const okMsg = `✅ Licencia PRO Permanente activada para ${cleanTarget} (vitalicia · prueba_gratis · $0 MXN).`;
          setStatusFeedback({ kind: 'success', message: okMsg });
          onShowToast(okMsg, true);
        } else {
          const errMsg =
            cloudRes.error ||
            'No se pudo confirmar la escritura en Firestore. Revisa tu conexión o permisos de administrador.';
          setStatusFeedback({ kind: 'error', message: errMsg });
          onShowToast(errMsg);
        }
      } catch (err) {
        const exactErr = err instanceof Error ? err.message : String(err);
        setStatusFeedback({ kind: 'error', message: exactErr });
        onShowToast(exactErr);
      } finally {
        setIsActivatingCortesia(false);
      }
    };

    return (
      <div
        id="admin-permanent-test-pro-section"
        className="mt-6 pt-5 border-t border-slate-700/80"
      >
        <div className="rounded-2xl border border-violet-400/45 bg-violet-950/25 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-black uppercase tracking-wider text-violet-300">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                Pruebas Internas / Cortesías ($0 MXN)
              </span>
              <h3 className="m-0 mt-0.5 text-[15.5px] font-extrabold text-white">
                Planes PRO Permanentes sin costo
              </h3>
              <p className="m-0 mt-1 text-[12px] text-slate-300 leading-snug">
                Activa acceso PRO permanente (<span className="mono font-bold text-violet-200">plan: vitalicia · tipo: prueba_gratis</span>) por ID de Equipo para tus pruebas o cortesías. Nunca suma a ventas, ingresos ni a Conversión a PRO Pagado.
              </p>
            </div>
            {activeCortesiasCount > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-violet-500/20 border border-violet-400/40 text-violet-200 text-[11px] font-extrabold mono shrink-0">
                {activeCortesiasCount} cortesía(s) activa(s)
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="inp-admin-perm-device" className="block text-[11.5px] font-bold text-slate-300 mb-1">
                ID de Equipo destino *
              </label>
              <input
                id="inp-admin-perm-device"
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={cortesiaDeviceId}
                onChange={(e) => {
                  setCortesiaDeviceId(sanitizeCortesiaDeviceIdTyping(e.target.value));
                  if (statusFeedback?.kind === 'error') setStatusFeedback(null);
                }}
                placeholder="ALM-XXXX"
                className="mono w-full min-h-[42px] px-3 py-2 rounded-xl border border-violet-400/40 bg-slate-950 text-violet-200 font-bold text-[13.5px]"
              />
            </div>
            <div>
              <label htmlFor="inp-admin-perm-cliente" className="block text-[11.5px] font-bold text-slate-300 mb-1">
                Nota / Etiqueta (opcional)
              </label>
              <input
                id="inp-admin-perm-cliente"
                type="text"
                autoComplete="off"
                value={cortesiaNota}
                onChange={(e) => setCortesiaNota(e.target.value)}
                placeholder="Ej. Teléfono de pruebas / Cortesía"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
              />
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              id="btn-admin-activate-perm-test"
              disabled={isActivatingCortesia}
              onClick={() => void handleActivateCortesia()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-extrabold text-[13px] inline-flex items-center justify-center gap-2 cursor-pointer shadow-md disabled:opacity-60"
            >
              <Crown className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{isActivatingCortesia ? 'Activando en Firestore...' : 'Activar PRO Permanente ($0 MXN)'}</span>
            </button>

            {generatedKey && (
              <div
                id="admin-perm-test-key-result"
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-violet-400/50 bg-slate-950/90 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <span className="block text-[10px] font-bold uppercase text-violet-300">
                    Clave Permanente ($0 · vitalicia · prueba_gratis)
                  </span>
                  <strong className="mono text-[13.5px] text-white">{generatedKey}</strong>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(generatedKey).catch(() => {});
                    onShowToast(`Clave permanente ${generatedKey} copiada`, true);
                  }}
                  className="min-h-[34px] px-2.5 rounded-lg bg-violet-600/30 hover:bg-violet-600/50 border border-violet-400/50 text-violet-100 text-[11px] font-bold cursor-pointer"
                >
                  Copiar
                </button>
              </div>
            )}
          </div>

          {statusFeedback && (
            <div
              id="admin-perm-test-status"
              role={statusFeedback.kind === 'error' ? 'alert' : 'status'}
              className={`mt-3 px-3.5 py-2.5 rounded-xl border text-[12px] font-bold leading-snug ${
                statusFeedback.kind === 'success'
                  ? 'border-emerald-400/55 bg-emerald-500/15 text-emerald-100'
                  : 'border-rose-400/55 bg-rose-500/15 text-rose-100'
              }`}
            >
              {statusFeedback.message}
            </div>
          )}
        </div>
      </div>
    );
  }
);

AdminCortesiaProSection.displayName = 'AdminCortesiaProSection';
