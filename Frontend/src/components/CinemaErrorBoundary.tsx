import { Component, type ReactNode } from 'react';
export class CinemaErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true }; }
  render() {
    return this.state.failed ? <div className="cinema-app"><main className="c-main"><section className="c-card c-empty" role="alert"><h1>Chưa thể mở trang</h1><p className="c-muted">Có sự cố khi hiển thị. Vui lòng tải lại trang để tiếp tục.</p><button className="c-button" onClick={() => window.location.reload()}>Tải lại trang</button></section></main></div> : this.props.children;
  }
}
