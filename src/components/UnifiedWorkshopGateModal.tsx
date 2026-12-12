import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  ExternalLink,
  FileText,
  Lock,
  Mail,
  MapPin,
  Phone,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  ESTADOS_MEXICO,
  formatEstadoMunicipio,
  GOOGLE_CLOUD_PERSUASIVE_TIP,
  GOOGLE_CONNECT_BENEFIT_SUBTITLE,
  GOOGLE_CONNECT_CTA_LABEL,
  inferEstadoFromUbicacion,
  LEGAL_DISCLAIMER_TEXT,
  normalizeEstadoMexico,
  PRE_CUT_WARNING_TEXT,
} from '../utils/alumineroLogic';
import type { TallerConfig } from '../utils/storageHelpers';
import {
  REGISTER_ESTADO_BENEFIT_NOTE,
  validateRegistrationEstado,
} from '../utils/userEstadoLogic';
import { validateWorkshopRegistrationPhone } from '../utils/adminDevicesLogic';
import type { LegalDocType } from './LegalModal';

export interface UnifiedWorkshopGateModalProps {
  open: boolean;
  hasFullAccess?: boolean;
  blocking?: boolean;
  taller: TallerConfig;
  detectedEstado?: string;
  targetToolLabel?: string;
  customSubtitle?: string;
  googleAuthLoading?: boolean;
  googleAuthError?: string | null;
  onOpenLegalDoc?: (doc: Exclude<LegalDocType, null>) => void;
  onContinueWithGoogle: (selectedEstado?: string) => Promise<void> | void;
  onSaveManual: (data: {
    nombre: string;
    correo: string;
    tel: string;
    estado: string;
    municipio: string;
    ubicacion: string;
    termsAcceptedAt: number;
  }) => void;
  onClose: () => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const UnifiedWorkshopGateModal: React.FC<UnifiedWorkshopGateModalProps> = ({
  open,
  hasFullAccess = false,
  blocking = false,
  taller,
  detectedEstado = '',
  targetToolLabel,
  customSubtitle,
  googleAuthLoading = false,
  googleAuthError = null,
  onOpenLegalDoc,
  onContinueWithGoogle,
  onSaveManual,
  onClose,
}) => {
  const [nombre, setNombre] = useState(
    taller.nombre && taller.nombre !== 'Mi Taller de Aluminio' ? taller.nombre : ''
  );
  const [correo, setCorreo] = useState(taller.correo || '');
  const [tel, setTel] = useState(taller.tel || '');
  const [estado, setEstado] = useState(
    normalizeEstadoMexico(taller.estado) ||
      inferEstadoFromUbicacion(taller.ubicacion) ||
      normalizeEstadoMexico(detectedEstado)
  );
  const [municipio, setMunicipio] = useState(taller.municipio || '');
  const [accepted, setAccepted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const normalizedDetectedEstado = normalizeEstadoMexico(detectedEstado);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setAccepted(false);
    setEstado((prev) => {
      if (normalizeEstadoMexico(prev)) return prev;
      return (
        normalizeEstadoMexico(taller.estado) ||
        inferEstadoFromUbicacion(taller.ubicacion) ||
        normalizedDetectedEstado ||
        ''
      );
    });
  }, [open, taller.estado, taller.ubicacion, normalizedDetectedEstado]);

  if (hasFullAccess) return null;
  if (!open) return null;

  const cleanNombre = nombre.trim();
  const cleanCorreo = correo.trim().toLowerCase();
  const cleanTel = tel.trim();
  const cleanEstado = normalizeEstadoMexico(estado);
  const cleanMunicipio = municipio.trim();
  const cleanUbicacion = formatEstadoMunicipio(cleanEstado, cleanMunicipio);
  const phoneValidation = validateWorkshopRegistrationPhone(cleanTel, 8);
  const isWhatsappValid = phoneValidation.ok;
  const isEmailValid = cleanCorreo === '' || EMAIL_RE.test(cleanCorreo);
  const isEstadoValid = Boolean(cleanEstado);
  const canSubmitManual =
    accepted && cleanNombre.length >= 2 && isWhatsappValid && isEmailValid && isEstadoValid;
  const canUseGoogle = accepted && !googleAuthLoading;
  const isEstadoAutoPreselected =
    Boolean(normalizedDetectedEstado) && cleanEstado === normalizedDetectedEstado;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accepted) {
      setFormError(
        'Debes marcar la casilla "He leído y acepto los Términos, Condiciones y Aviso de Privacidad" para continuar.'
      );
      return;
    }
    if (cleanNombre.length < 2) {
      setFormError('Ingresa el Nombre de tu Taller o tu nombre completo.');
      return;
    }
    if (!phoneValidation.ok) {
      setFormError(
        phoneValidation.error ||
          'Ingresa tu número de WhatsApp real (mínimo 8 dígitos) para activar tus 3 días PRO gratis.'
      );
      return;
    }
    if (!isEmailValid) {
      setFormError('Si deseas agregar correo, ingresa un formato válido (ej. taller@correo.com).');
      return;
    }
    const estadoCheck = validateRegistrationEstado(estado);
    if (!estadoCheck.ok || !estadoCheck.estado) {
      setFormError(
        estadoCheck.error ||
          'Selecciona tu Estado de la República Mexicana para continuar.'
      );
      return;
    }
    setFormError(null);
    onSaveManual({
      nombre: cleanNombre,
      correo: cleanCorreo,
      tel: cleanTel,
      estado: estadoCheck.estado,
      municipio: cleanMunicipio,
      ubicacion: cleanUbicacion,
      termsAcceptedAt: Date.now(),
    });
  };

  return (
    <div
      id="unified-workshop-gate-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unified-workshop-gate-title"
      className="fixed inset-0 z-[10060] bg-slate-950/88 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={(e) => {
        if (!blocking && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[600px] max-h-[94dvh] rounded-2xl border border-slate-700/90 bg-[#0F172A] text-slate-100 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#111C33] border-b border-slate-700/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/25 border border-emerald-400/50 text-emerald-300 flex items-center justify-center shrink-0">
              <Scale className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <span className="block text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                {targetToolLabel
                  ? `Para ${targetToolLabel} · Activa 3 días PRO gratis`
                  : 'Registro único de taller · Activa 3 días PRO gratis'}
              </span>
              <h2
                id="unified-workshop-gate-title"
                className="m-0 text-[16px] sm:text-[18px] font-black text-white leading-tight"
              >
                Registra tu Taller y Activa 3 Días Gratis
              </h2>
              {customSubtitle && (
                <p
                  id="unified-workshop-gate-subtitle"
                  className="m-0 mt-1 text-[12px] font-semibold text-slate-200 leading-snug"
                >
                  {customSubtitle}
                </p>
              )}
            </div>
          </div>
          {!blocking && (
            <button
              type="button"
              id="btn-close-unified-workshop-gate"
              onClick={onClose}
              aria-label="Cerrar ventana"
              className="min-w-[36px] min-h-[36px] rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Scrollable Content */}
        <form
          onSubmit={handleManualSubmit}
          className="flex-1 overflow-y-auto px-4 sm:px-5 py-3 space-y-3"
        >
          {/* PASO 1: Aviso Legal y Privacidad (Bloqueante hasta aceptar) */}
          <div className="space-y-2 p-3 rounded-xl border border-amber-400/35 bg-slate-900/95">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11.5px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Paso 1 · Aviso Legal y Privacidad</span>
              </div>
              {onOpenLegalDoc && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    id="btn-gate-open-terminos"
                    onClick={() => onOpenLegalDoc('terminos')}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sky-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Términos</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    id="btn-gate-open-aviso-legal"
                    onClick={() => onOpenLegalDoc('deslinde')}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Aviso Legal</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    id="btn-gate-open-privacidad"
                    onClick={() => onOpenLegalDoc('privacidad')}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Privacidad</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            <div
              id="unified-legal-scroll-body"
              className="max-h-[96px] overflow-y-auto px-3 py-2 rounded-xl border border-slate-700 bg-[#0B1222] text-[11.5px] leading-relaxed text-slate-200 space-y-2"
            >
              <div className="p-2 rounded-lg border border-amber-400/40 bg-amber-950/40 text-amber-100 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="m-0 text-[11px] font-bold leading-snug">
                  {PRE_CUT_WARNING_TEXT.replace(/^⚠️\s*/, '')}
                </p>
              </div>
              <div className="whitespace-pre-line font-sans text-slate-200">
                {LEGAL_DISCLAIMER_TEXT}
              </div>
            </div>

            <label
              htmlFor="chk-unified-legal-accept"
              className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-colors cursor-pointer ${
                accepted
                  ? 'border-emerald-400/70 bg-emerald-950/35'
                  : 'border-amber-400/50 bg-slate-950/80 hover:border-sky-400/60'
              }`}
            >
              <input
                id="chk-unified-legal-accept"
                type="checkbox"
                checked={accepted}
                onChange={(e) => {
                  setAccepted(e.target.checked);
                  if (e.target.checked) setFormError(null);
                }}
                className="mt-0.5 w-5 h-5 rounded accent-emerald-500 shrink-0 cursor-pointer"
              />
              <span className="text-[12.5px] font-bold text-slate-100 leading-snug select-none">
                He leído y acepto los Términos, Condiciones y Aviso de Privacidad
              </span>
            </label>

            {!accepted && (
              <div
                id="unified-legal-lock-hint"
                className="px-3 py-1.5 rounded-lg bg-slate-800/90 border border-slate-700 text-slate-300 text-[11.5px] font-semibold flex items-center gap-2"
              >
                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                <span>Marca la casilla de aceptación para desbloquear el registro y tus 3 días gratis.</span>
              </div>
            )}
          </div>

          {/* PASO 2: Opción rápida con Google */}
          <div className="p-3 rounded-xl border border-sky-400/40 bg-sky-950/40 space-y-2">
            <div className="text-[12px] font-extrabold text-sky-200">
              Paso 2 · Registro rápido con Google (1 toque):
            </div>
            <button
              type="button"
              id="btn-unified-gate-google"
              disabled={!canUseGoogle}
              onClick={() => onContinueWithGoogle(cleanEstado || undefined)}
              className={`w-full min-h-[44px] px-4 rounded-xl font-extrabold text-[14px] flex items-center justify-center gap-2.5 shadow-md border transition-colors ${
                canUseGoogle
                  ? 'bg-white hover:bg-slate-100 text-slate-900 border-slate-200 cursor-pointer'
                  : 'bg-slate-700 text-slate-200 border-slate-500 cursor-not-allowed'
              }`}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" className="shrink-0" aria-hidden="true">
                <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.14-4.06 1.14-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z" />
                <path fill="#FBBC05" d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.38l4-3.1z" />
                <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.94 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z" />
              </svg>
              <span>{googleAuthLoading ? 'Conectando con Google...' : GOOGLE_CONNECT_CTA_LABEL}</span>
            </button>
            <p
              id="unified-gate-google-persuasive-tip"
              className="m-0 p-2 rounded-lg border border-sky-400/35 bg-sky-900/40 text-[11.5px] text-sky-100 leading-snug font-bold"
            >
              ☁️ {GOOGLE_CLOUD_PERSUASIVE_TIP}
            </p>
            <p
              id="unified-gate-google-benefit"
              className="m-0 text-[11.5px] text-sky-100/90 leading-snug font-semibold"
            >
              {GOOGLE_CONNECT_BENEFIT_SUBTITLE}
            </p>
            {googleAuthError && (
              <div
                id="unified-gate-google-error"
                role="alert"
                className="p-2.5 rounded-lg border border-rose-400/70 bg-rose-950/90 text-rose-100 text-[11.5px] font-semibold leading-snug"
              >
                {googleAuthError}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            <span className="h-px flex-1 bg-slate-700" />
            <span>O completa tu Taller y activa 3 días gratis</span>
            <span className="h-px flex-1 bg-slate-700" />
          </div>

          {/* Campos principales: Nombre de Taller, WhatsApp y Estado (preseleccionado) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="inp-unified-taller-nombre"
                className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-200 mb-1"
              >
                <Building2 className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                <span>Nombre de Taller *</span>
              </label>
              <input
                id="inp-unified-taller-nombre"
                type="text"
                required
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej. Aluminio y Vidrio San José"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-600 bg-slate-900 text-white text-[13.5px] font-semibold focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="inp-unified-taller-whatsapp"
                className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-200 mb-1"
              >
                <Phone className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>WhatsApp *</span>
              </label>
              <input
                id="inp-unified-taller-whatsapp"
                type="tel"
                required
                value={tel}
                onChange={(e) => setTel(e.target.value)}
                placeholder="Ej. 55 4890 2310"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-600 bg-slate-900 text-white text-[13.5px] font-semibold focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="sel-unified-taller-estado"
                className="flex items-center justify-between gap-1.5 text-[12px] font-extrabold text-slate-200 mb-1"
              >
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  <span>Estado *</span>
                </span>
                {isEstadoAutoPreselected && (
                  <span
                    id="unified-estado-autodetected-badge"
                    className="text-[10px] font-bold text-emerald-300"
                  >
                    Detectado automáticamente
                  </span>
                )}
              </label>
              <select
                id="sel-unified-taller-estado"
                required
                aria-required="true"
                aria-describedby="unified-estado-benefit-note"
                value={estado}
                onChange={(e) => {
                  setEstado(normalizeEstadoMexico(e.target.value) || '');
                  if (formError) setFormError(null);
                }}
                className={`w-full min-h-[42px] px-3 rounded-xl border bg-slate-900 text-white text-[13.5px] font-semibold focus:border-sky-400 focus:outline-none ${
                  !cleanEstado ? 'border-amber-400/70' : 'border-slate-600'
                }`}
              >
                <option value="">Selecciona tu estado (obligatorio)...</option>
                {ESTADOS_MEXICO.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <p
                id="unified-estado-benefit-note"
                className="m-0 px-2.5 py-2 rounded-lg border border-emerald-400/30 bg-emerald-950/35 text-[11.5px] leading-snug text-emerald-100 font-semibold"
              >
                {REGISTER_ESTADO_BENEFIT_NOTE}
              </p>
            </div>

            <div>
              <label
                htmlFor="inp-unified-taller-correo"
                className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-200 mb-1"
              >
                <Mail className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                <span>Correo electrónico (opcional)</span>
              </label>
              <input
                id="inp-unified-taller-correo"
                type="email"
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
                placeholder="Ej. taller@correo.com"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-600 bg-slate-900 text-white text-[13.5px] font-semibold focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="inp-unified-taller-ciudad"
                className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-200 mb-1"
              >
                <MapPin className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                <span>Municipio / Ciudad (opcional)</span>
              </label>
              <input
                id="inp-unified-taller-ciudad"
                type="text"
                value={municipio}
                onChange={(e) => setMunicipio(e.target.value)}
                placeholder="Ej. Guadalajara, Cuernavaca..."
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-600 bg-slate-900 text-white text-[13.5px] font-semibold focus:border-sky-400 focus:outline-none"
              />
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="p-2.5 rounded-xl border border-rose-400/60 bg-rose-950/80 text-rose-100 text-[12px] font-bold"
            >
              {formError}
            </div>
          )}

          <button
            type="submit"
            id="btn-unified-gate-save"
            disabled={!canSubmitManual}
            className="w-full min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-black text-[14.5px] inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg"
          >
            <ShieldCheck className="w-4.5 h-4.5" aria-hidden="true" />
            <span>Registrarme y activar 3 días gratis</span>
          </button>
        </form>
      </div>
    </div>
  );
};
