import React from 'react';
import { repairCorruptLocalDataAndReload } from '../utils/safeHydration';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string | number | boolean;
  title?: string;
  isModal?: boolean;
  isRoot?: boolean;
  onGoHome?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorStack: string;
  repairing: boolean;
}

function dismissBootLoaderSafely(): void {
  if (typeof window === 'undefined') return;
  try {
    const win = window as Window & { __alumineroHideLoader?: () => void };
    win.__alumineroHideLoader?.();
    const el = document.getElementById('app-loader');
    if (el) {
      el.classList.add('ap-loader--hidden');
      el.style.display = 'none';
    }
  } catch {
    // ignorar si el DOM aún no está listo
  }
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      errorStack: '',
      repairing: false,
    };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    dismissBootLoaderSafely();
    const msg =
      error instanceof Error
        ? `${error.name ? `${error.name}: ` : ''}${error.message || 'Error de renderizado'}`
        : typeof error === 'string'
          ? error
          : 'Error inesperado al mostrar esta sección.';
    const stack =
      error instanceof Error && typeof error.stack === 'string'
        ? error.stack.split('\n').slice(0, 4).join('\n')
        : '';
    return {
      hasError: true,
      errorMessage: msg,
      errorStack: stack,
      repairing: false,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    dismissBootLoaderSafely();
    try {
      console.error('[Aluminero Pro ErrorBoundary]', error, info?.componentStack);
    } catch {
      // ignorar si consola no está disponible
    }
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '', errorStack: '', repairing: false });
    }
  }

  private handleRepairAndReload = () => {
    if (this.state.repairing) return;
    this.setState({ repairing: true });
    void repairCorruptLocalDataAndReload();
  };

  private handleGoHome = () => {
    this.setState({ hasError: false, errorMessage: '', errorStack: '', repairing: false });
    if (typeof this.props.onGoHome === 'function') {
      this.props.onGoHome();
    } else if (typeof window !== 'undefined') {
      try {
        window.location.href = `${window.location.origin}${window.location.pathname}`;
      } catch {
        window.location.reload();
      }
    }
  };

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '', errorStack: '', repairing: false });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.props.title || 'No se pudo cargar este apartado';
    const card = (
      <div
        id="aluminero-error-boundary-card"
        role="alert"
        aria-live="assertive"
        className="w-full max-w-[460px] mx-auto rounded-2xl border border-sky-400/40 bg-[#0B2545] text-white p-5 sm:p-6 shadow-2xl text-center"
      >
        <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-amber-500/20 border border-amber-400/50 text-amber-300 flex items-center justify-center text-[24px]">
          ⚠️
        </div>
        <h2 className="m-0 text-[18px] font-extrabold text-white leading-snug">{title}</h2>
        <p className="m-0 mt-2 text-[13px] text-slate-200 leading-relaxed">
          Se detectó un problema al leer datos locales o sincronizados. Puedes reparar los datos locales y recargar sin perder tu cuenta en la nube.
        </p>
        {this.state.errorMessage && (
          <div
            id="error-boundary-details"
            className="mt-3 px-3 py-2.5 rounded-xl bg-slate-950/80 border border-rose-400/30 text-[11.5px] text-rose-200 font-mono break-words text-left max-h-[120px] overflow-y-auto whitespace-pre-wrap"
          >
            {this.state.errorMessage}
            {this.state.errorStack ? `\n${this.state.errorStack}` : ''}
          </div>
        )}
        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            id="btn-error-repair-reload"
            disabled={this.state.repairing}
            onClick={this.handleRepairAndReload}
            className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-70 active:scale-[0.98] text-white font-extrabold text-[14px] cursor-pointer shadow-lg transition-all"
          >
            {this.state.repairing
              ? 'Reparando datos y recargando...'
              : '🔄 Reparar datos locales y recargar'}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={this.handleGoHome}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-slate-100 font-bold text-[13px] cursor-pointer transition-all"
            >
              ← Volver al inicio
            </button>
            <button
              type="button"
              onClick={this.handleRetry}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-slate-100 font-bold text-[13px] cursor-pointer transition-all"
            >
              Reintentar
            </button>
          </div>
        </div>
      </div>
    );

    if (this.props.isModal) {
      return (
        <div className="fixed inset-0 z-[9995] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          {card}
        </div>
      );
    }

    if (this.props.isRoot) {
      return (
        <div className="min-h-screen w-full bg-[#090d16] text-white flex items-center justify-center p-4">
          {card}
        </div>
      );
    }

    return (
      <div className="min-h-[60vh] flex items-center justify-center px-3 py-8">
        {card}
      </div>
    );
  }
}
