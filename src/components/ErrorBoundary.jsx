import { Component } from "react";
import "./errorBoundary.css";

// Menahan kesalahan render satu bagian agar tidak merobohkan seluruh aplikasi
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error(
      `[${this.props.name ?? "komponen"}]`,
      error,
      info?.componentStack,
    );
  }

  render() {
    const { error } = this.state;
    const { name = "Bagian ini", inline, onClose, children } = this.props;
    if (!error) return children;
    if (inline)
      return (
        <div className="mv-toast" role="alert">
          {name} gagal ditampilkan. Detailnya ada di konsol.
        </div>
      );
    return (
      <div
        className="modal-overlay"
        role="alertdialog"
        aria-modal="true"
        aria-label="Terjadi kesalahan"
      >
        <div className="modal eb-box">
          <h3>{name} gagal ditampilkan</h3>
          <p>
            Bagian lain aplikasi tetap berjalan. Anda bisa mencoba lagi atau
            menutup jendela ini.
          </p>
          <pre>{String(error?.message ?? error)}</pre>
          <div className="eb-actions">
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
            >
              Coba lagi
            </button>
            {onClose && (
              <button type="button" onClick={onClose}>
                Tutup
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
