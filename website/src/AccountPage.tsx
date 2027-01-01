import { useEffect, useState } from 'react';
import { ArrowLeft, LogOut, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { siteConfig } from './siteConfig';

type Device = { id: string; device_name: string; client_type: string; created_at: string; last_used_at: string; current: boolean };
type Account = { id: string; phone: string; created_at: string };
type FormMode = 'login' | 'register' | 'sms' | 'reset';

function csrfToken() {
  return document.cookie.split('; ').find((item) => item.startsWith('emag_csrf='))?.slice('emag_csrf='.length) ?? '';
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/v1/auth${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken(), ...init.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { detail?: string };
    throw new Error(body.detail ?? '请求失败，请稍后重试。');
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function AccountPage() {
  const [account, setAccount] = useState<Account | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [mode, setMode] = useState<FormMode>('login');
  const [phone, setPhone] = useState('+86');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function refreshAccount() {
    try {
      const [nextAccount, nextDevices] = await Promise.all([
        apiRequest<Account>('/me'), apiRequest<Device[]>('/sessions'),
      ]);
      setAccount(nextAccount);
      setDevices(nextDevices);
    } catch { setAccount(null); setDevices([]); }
  }

  useEffect(() => { void refreshAccount(); }, []);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage('');
    try { await action(); setMessage(success); await refreshAccount(); }
    catch (error) { setMessage(error instanceof Error ? error.message : '请求失败，请稍后重试。'); }
    finally { setBusy(false); }
  }

  function submit() {
    if (mode === 'login') return run(() => apiRequest('/login/password', { method: 'POST', body: JSON.stringify({ phone, password, device_name: navigator.userAgent.slice(0, 100), client_type: 'web' }) }), '登录成功。');
    if (mode === 'sms') return run(() => apiRequest('/login/sms', { method: 'POST', body: JSON.stringify({ phone, code, device_name: navigator.userAgent.slice(0, 100) }) }), '登录成功。');
    if (mode === 'register') return run(() => apiRequest('/register', { method: 'POST', body: JSON.stringify({ phone, code, password, device_name: navigator.userAgent.slice(0, 100) }) }), '账号已创建。');
    return run(() => apiRequest('/password/reset', { method: 'POST', body: JSON.stringify({ phone, code, password }) }), '密码已重置，原有设备会退出登录。');
  }

  function requestCode(purpose: string) {
    return run(() => apiRequest('/challenge', { method: 'POST', body: JSON.stringify({ phone, purpose }) }), '如请求有效，验证码已发送，请在 5 分钟内使用。');
  }

  return <div className="site-shell account-page">
    <header className="site-header"><a className="brand" href="/"><img width="38" height="38" src="/assets/mark.svg" alt=""/>eMAG 卖家工具箱</a><a className="privacy-back" href="/"><ArrowLeft size={15}/>返回首页</a></header>
    <main className="section-wrap account-content">
      <p className="eyebrow"><ShieldCheck size={16}/> 账号与安全</p>
      <h1>用户中心</h1>
      <p>基础工具无需登录。账号用于管理会员权益和各设备登录状态。</p>
      {account ? <section className="account-card">
        <h2>账号安全</h2><p>手机号 {account.phone}</p>
        <h3><Smartphone size={18}/> 已登录设备</h3>
        <ul className="device-list">{devices.map((device) => <li key={device.id}>
          <span><b>{device.device_name}</b><small>{device.client_type} · 最近使用 {new Date(device.last_used_at).toLocaleString()}</small></span>
          <button type="button" onClick={() => void run(() => apiRequest(`/sessions/${device.id}`, { method: 'DELETE' }), '设备已退出。')}>{device.current ? '退出此设备' : '撤销'}</button>
        </li>)}</ul>
        <div className="account-actions">
          <button type="button" onClick={() => void run(() => apiRequest('/sessions', { method: 'DELETE' }), '全部设备已退出。')}><LogOut size={16}/>退出全部设备</button>
          <button type="button" className="danger" onClick={() => { if (window.confirm('删除账号会撤销全部登录状态并移除手机号和密码。已产生的安全审计记录将去标识化保留。是否继续？')) void run(() => apiRequest('/account', { method: 'DELETE' }), '账号信息已删除。'); }}><Trash2 size={16}/>删除账号</button>
        </div>
      </section> : <section className="account-card">
        <h2>{({ login: '登录', register: '创建账号', sms: '短信登录', reset: '重置密码' })[mode]}</h2>
        <form onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <label>手机号（默认 +86）<input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+8613800138000" autoComplete="tel" required/></label>
          {mode !== 'sms' && <label>{mode === 'login' ? '密码' : '设置新密码'}<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={10} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required/></label>}
          {mode !== 'login' && <label>短信验证码<div className="code-field"><input value={code} onChange={(event) => setCode(event.target.value)} inputMode="numeric" pattern="\d{6}" maxLength={6} required/><button type="button" disabled={busy} onClick={() => void requestCode(mode === 'register' ? 'register' : mode === 'reset' ? 'reset' : 'login')}>发送验证码</button></div></label>}
          <button className="button button-primary" type="submit" disabled={busy}>{busy ? '处理中…' : '继续'}</button>
        </form>
        <div className="account-modes">{(['login', 'sms', 'register', 'reset'] as FormMode[]).filter((item) => item !== mode).map((item) => <button key={item} type="button" onClick={() => { setMode(item); setCode(''); setMessage(''); }}>{({ login: '密码登录', sms: '短信登录', register: '注册账号', reset: '忘记密码' })[item]}</button>)}</div>
      </section>}
      {message && <p className="account-message" role="status">{message}</p>}
      <p className="account-legal">继续即表示你同意<a href="/terms.html">用户协议</a>和<a href="/privacy.html">隐私政策</a>。{siteConfig.supportEmail}</p>
    </main>
  </div>;
}
