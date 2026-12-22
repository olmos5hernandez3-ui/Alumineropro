import React from 'react';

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
  errorStackFirstLine: string;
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

function extractFirstStackLine(error: unknown, rawMessage: string): string {
  if (!(error instanceof Error) || typeof error.stack !== 'string') return '';
  const lines = error.stack
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return '';
  if (lines.length > 1 && rawMessage && lines[0].includes(rawMessage)) {
    return lines[1];
  }
  return lines[0];
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      errorStackFirstLine: '',
    };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    dismissBootLoaderSafely();
    const rawMessage =
      error instanceof Error
        ? error.message || error.name || 'Error de renderizado'
        : typeof error === 'string'
          ? error
          : 'Error inesperado al renderizar.';
    const errorMessage =
      error instanceof Error && error.name && !rawMessage.startsWith(`${error.name}:`)
        ? `${error.name}: ${rawMessage}`
        : rawMessage;
    const errorStackFirstLine = extractFirstStackLine(error, rawMessage);
    return {
      hasError: true,
      errorMessage,
      errorStackFirstLine,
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
      this.setState({ hasError: false, errorMessage: '', errorStackFirstLine: '' });
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '', errorStackFirstLine: '' });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.props.title || 'No se pudo cargar esta pantalla';
    const card = (
      <div
        id="aluminero-error-boundary-card"
        role="alert"
        aria-live="assertive"
        className="w-full max-w-[460px] mx-auto rounded-2xl border border-slate-600 bg-slate-900 text-slate-100 p-5 sm:p-6 shadow-2xl text-left"
      >
        <h2 className="m-0 text-[18px] font-extrabold text-white leading-snug">{title}</h2>
        <div
          id="error-boundary-details"
          className="mt-3 px-3 py-2.5 rounded-xl bg-slate-950 border border-rose-400/40 text-[12px] text-rose-200 font-mono break-words whitespace-pre-wrap"
        >
          <div>{this.state.errorMessage || 'Error inesperado'}</div>
          {this.state.errorStackFirstLine ? (
            <div className="mt-1.5 text-slate-300">{this.state.errorStackFirstLine}</div>
          ) : null}
        </div>
        <div className="mt-4 flex items-center gap-2.5">
          <button
            type="button"
            id="btn-error-retry"
            onClick={this.handleRetry}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.98] text-white font-extrabold text-[14px] cursor-pointer transition-all"
          >
            Reintentar
          </button>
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
        <div className="min-h-screen w-full bg-slate-950 text-slate-100 flex items-center justify-center p-4">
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
