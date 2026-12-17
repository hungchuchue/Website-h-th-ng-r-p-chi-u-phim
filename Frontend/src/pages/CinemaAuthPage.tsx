import { useState, type FormEvent } from 'react';
import { ArrowRight, Check, ShieldCheck } from 'lucide-react';
import { CinemaLink } from '../components/CinemaUi';
import { useCinemaAuth } from '../hooks/useCinemaAuth.tsx';
import { navigate } from '../utils/cinema-routing.ts';

export function CinemaAuthPage({ admin = false, returnTo }: { admin?: boolean; returnTo: string }) {
  const auth = useCinemaAuth();
  const [register, setRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (busy) return;
    if (register && password !== confirmation) { setError('Mật khẩu xác nhận chưa khớp.'); return; }
    setBusy(true); setError('');
    try {
      if (register) await auth.register(email.trim(), password, name.trim());
      else await auth.login(email.trim(), password, admin ? 'ADMIN' : 'CUSTOMER');
      navigate(admin && returnTo === '/cinema' ? '/cinema/admin' : returnTo, true);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Chưa thể đăng nhập. Vui lòng thử lại.'); }
    finally { setBusy(false); }
  };
  return <div className="c-auth-layout"><section className="c-auth-story"><p className="c-eyebrow">CHÀO MỪNG ĐẾN TROOND CINEMA</p><h1>Mỗi tấm vé.<br /><span>Một trải nghiệm <br />đáng nhớ.</span></h1><p className="c-auth-description">Đăng nhập hoặc đăng ký để đặt vé, theo dõi giao dịch và nhận vé điện tử. Tất cả trạng thái đặt vé được lưu theo từng mã giao dịch.</p><ul>{['Theo dõi quá trình giữ ghế theo thời gian thực', 'Nhận vé điện tử khi đã xác minh thanh toán', 'Tra cứu vé và lịch sử giao dịch bất kỳ lúc nào'].map((text) => <li key={text}><Check size={18} />{text}</li>)}</ul></section>
    <section className="c-auth-card c-card"><p className="c-eyebrow">{admin ? 'TÀI KHOẢN QUẢN TRỊ' : 'TÀI KHOẢN KHÁCH HÀNG'}</p><h2>{register ? 'Tạo tài khoản' : 'Đăng nhập'}</h2><p className="c-muted">{register ? 'Tham gia TROOND để trải nghiệm đặt vé thuận tiện.' : 'Nhập thông tin của bạn để tiếp tục.'}</p><form onSubmit={(event) => void submit(event)}>
      {register && <label className="c-field">Họ và tên<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={120} placeholder="Nguyễn Văn A" required /></label>}
      <label className="c-field">{admin ? 'Tên đăng nhập' : 'Email'}<input value={email} onChange={(event) => setEmail(event.target.value)} type={admin ? 'text' : 'email'} autoComplete={admin ? 'username' : 'email'} placeholder={admin ? 'Tên đăng nhập quản trị' : 'ban@example.com'} maxLength={254} required /></label>
      <label className="c-field">Mật khẩu<input value={password} onChange={(event) => setPassword(event.target.value)} type="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 12 : 1} maxLength={128} placeholder="Nhập mật khẩu" required />{register && <small>Từ 12 đến 128 ký tự.</small>}</label>
      {register && <label className="c-field">Xác nhận mật khẩu<input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} type="password" autoComplete="new-password" placeholder="Nhập lại mật khẩu" required /></label>}
      {error && <p className="c-form-error" role="alert">{error}</p>}<button className="c-button c-auth-submit" disabled={busy}>{busy ? 'Đang xử lý…' : register ? 'Đăng ký tài khoản' : 'Đăng nhập'} <ArrowRight size={17} /></button>
    </form>{!admin ? <p className="c-auth-switch">{register ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'} <button onClick={() => { setRegister(!register); setError(''); setPassword(''); setConfirmation(''); }}>{register ? 'Đăng nhập' : 'Đăng ký ngay'}</button></p> : <p className="c-auth-security"><ShieldCheck size={15} /> Dành cho tài khoản được cấp quyền quản trị</p>}
      <CinemaLink href={admin ? '/cinema/auth' : '/cinema/auth?accountType=ADMIN&returnTo=%2Fcinema%2Fadmin'} className="c-auth-admin-link">{admin ? 'Đăng nhập khách hàng' : 'Đăng nhập quản trị'}</CinemaLink>
    </section></div>;
}
