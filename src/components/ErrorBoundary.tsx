import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kendala saat memuat tampilan.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FDF0E8] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#EFE8E2] p-8 rounded-2xl shadow-sm">
            <h2 className="font-display text-2xl font-bold text-[#1E1E24]">
              Tampilan Mengalami Kendala
            </h2>
            <p className="mt-3 text-sm text-[#52525B] leading-relaxed">
              Aplikasi tidak dapat menyelesaikan permintaan terakhir. Silakan muat ulang halaman atau kembali ke beranda.
            </p>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-sm font-semibold bg-[#EC6523] text-white rounded-lg hover:bg-[#D4551A] transition-colors cursor-pointer"
              >
                Muat Ulang Halaman
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2 text-sm font-semibold border border-[#EFE8E2] text-[#1E1E24] rounded-lg hover:bg-[#FDF0E8] transition-colors cursor-pointer"
              >
                Coba Lagi
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
