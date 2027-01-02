import { useEffect, useState } from 'react';
import { ArrowLeft, LogOut, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { formatBeijingTime } from '../../plugin/src/utils/beijingTime';
import { siteConfig } from './siteConfig';
import { readAccountCsrfToken } from './accountCsrf';

type Device = { id: string; device_name: string; client_type: string; created_at: string; last_used_at: string; current: boolean };
type Account = { id: string; phone: string; created_at: string };
type MembershipSummary = { memberships: Array<{ id: string; source: string; expires_at: string; plan: { name: string } }>; quotas: Array<{ entitlement_key: string; available: number; reserved: number; consumed: number; monthly_limit: number; reset_at: string }>; updated_at: string };
type FormMode = 'login' | 'register' | 'sms' | 'reset';

class AccountRequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readAccountCsrfToken(), ...init.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { detail?: string };
    throw new AccountRequestError(response.status, body.detail ?? '请求失败，请稍后重试。');
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function AccountPage() {
  const [account, setAccount] = useState<Account | null>(null);
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [membership, setMembership] = useState<MembershipSummary | null>(null);
  const [membershipError, setMembershipError] = useState('');
  const [redeemCode, setRedeemCode] = useState('');
  const [mode, setMode] = useState<FormMode>('login');
  const [phone, setPhone] = useState('+86');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function refreshAccount(): Promise<boolean> {
    try {
      const nextAccount = await apiRequest<Account>('/auth/me');
      setAccount(nextAccount);
    } catch (error) {
      if (!(error instanceof AccountRequestError) || error.status !== 401) throw error;
      setAccount(null);
      setDevices(null);
      setMembership(null);
      setMembershipError('');
      return false;
    }
    const [nextDevices, nextMembership] = await Promise.allSettled([
      apiRequest<Device[]>('/auth/sessions'), apiRequest<MembershipSummary>('/membership/me'),
    ]);
    setDevices(nextDevices.status === 'fulfilled' ? nextDevices.value : null);
    setMembership(nextMembership.status === 'fulfilled' ? nextMembership.value : null);
    if (nextMembership.status === 'fulfilled') {
      setMembershipError('');
    } else {
      const error = nextMembership.reason;
      setMembershipError(error instanceof AccountRequestError && error.status === 401
        ? '会员会话已失效，请退出后重新登录。'
        : '暂时无法读取会员权益，请刷新页面后重试。');
    }
    return true;
  }

  useEffect(() => {
    void refreshAccount().catch(() => setMessage('暂时无法读取登录状态，请刷新页面后重试。'));
  }, []);

  async function run(action: () => Promise<unknown>, success: string, expectSession = false) {
    setBusy(true);
    setMessage('');
    try {
      await action();
      const signedIn = await refreshAccount();
      if (expectSession && !signedIn) throw new Error('未能建立登录会话，请刷新页面后重试。');
      if (expectSession) {
        setPassword('');
        setCode('');
      }
      setMessage(success);
    }
    catch (error) { setMessage(error instanceof Error ? error.message : '请求失败，请稍后重试。'); }
    finally { setBusy(false); }
  }

  function submit() {
    if (mode === 'login') return run(() => apiRequest('/auth/login/password', { method: 'POST', body: JSON.stringify({ phone, password, device_name: navigator.userAgent.slice(0, 100), client_type: 'web' }) }), '登录成功。', true);
    if (mode === 'sms') return run(() => apiRequest('/auth/login/sms', { method: 'POST', body: JSON.stringify({ phone, code, device_name: navigator.userAgent.slice(0, 100) }) }), '登录成功。', true);
    if (mode === 'register') return run(() => apiRequest('/auth/register', { method: 'POST', body: JSON.stringify({ phone, code, password, device_name: navigator.userAgent.slice(0, 100) }) }), '账号已创建。', true);
    return run(() => apiRequest('/auth/password/reset', { method: 'POST', body: JSON.stringify({ phone, code, password }) }), '密码已重置，原有设备会退出登录。');
  }

  function requestCode(purpose: string) {
    return run(() => apiRequest('/auth/challenge', { method: 'POST', body: JSON.stringify({ phone, purpose }) }), '如请求有效，验证码已发送，请在 5 分钟内使用。');
  }

  return <div className="site-shell account-page">
    <header className="site-header"><a className="brand" href="/"><img width="38" height="38" src="/assets/mark.svg" alt=""/>eMAG 卖家工具箱</a><a className="privacy-back" href="/"><ArrowLeft size={15}/>返回首页</a></header>
    <main className="section-wrap account-content">
      <p className="eyebrow"><ShieldCheck size={16}/> 账号与安全</p>
      <h1>用户中心</h1>
      <p>基础工具无需登录。账号用于管理会员权益和各设备登录状态。</p>
      {account ? <section className="account-card">
        <h2>账号安全</h2><p>手机号 {account.phone}</p>
        <section className="membership-status" aria-labelledby="membership-title">
          <h3 id="membership-title">会员权益</h3>
          {membership === null ? <p>{membershipError || '正在读取会员权益…'}</p> : membership.memberships.length ? membership.memberships.map((item) => <p key={item.id}>{item.plan.name} · 到期 <time dateTime={item.expires_at}>{formatBeijingTime(item.expires_at)}</time></p>) : <p>当前没有生效的会员权益</p>}
          {membership?.quotas.map((quota) => <p key={quota.entitlement_key}>{quota.entitlement_key === 'gpsr_translate' ? '三语翻译' : quota.entitlement_key}：可用 {quota.available} / {quota.monthly_limit}，<time dateTime={quota.reset_at}>{formatBeijingTime(quota.reset_at)}</time> 重置</p>)}
          {membership && <small>更新于 <time dateTime={membership.updated_at}>{formatBeijingTime(membership.updated_at)}</time>（北京时间）</small>}
          <form onSubmit={(event) => { event.preventDefault(); void run(() => apiRequest('/membership/redeem', { method: 'POST', body: JSON.stringify({ code: redeemCode, request_id: crypto.randomUUID() }) }), '兑换成功。'); setRedeemCode(''); }}>
            <label>兑换码<input value={redeemCode} onChange={(event) => setRedeemCode(event.target.value)} autoComplete="off" required/></label>
            <button className="button button-primary" type="submit" disabled={busy || !redeemCode.trim()}>兑换权益</button>
          </form>
        </section>
        <h3><Smartphone size={18}/> 已登录设备</h3>
        {devices === null && <p>暂时无法读取设备列表，请刷新页面后重试。</p>}
        <ul className="device-list">{devices?.map((device) => <li key={device.id}>
          <span><b>{device.device_name}</b><small>{device.client_type} · 最近使用 <time dateTime={device.last_used_at}>{formatBeijingTime(device.last_used_at)}</time>（北京时间）</small></span>
          <button type="button" onClick={() => void run(() => apiRequest(`/auth/sessions/${device.id}`, { method: 'DELETE' }), '设备已退出。')}>{device.current ? '退出此设备' : '撤销'}</button>
        </li>)}</ul>
        <div className="account-actions">
          <button type="button" onClick={() => void run(() => apiRequest('/auth/sessions', { method: 'DELETE' }), '全部设备已退出。')}><LogOut size={16}/>退出全部设备</button>
          <button type="button" className="danger" onClick={() => { if (window.confirm('删除账号会撤销全部登录状态并移除手机号和密码。已产生的安全审计记录将去标识化保留。是否继续？')) void run(() => apiRequest('/auth/account', { method: 'DELETE' }), '账号信息已删除。'); }}><Trash2 size={16}/>删除账号</button>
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
