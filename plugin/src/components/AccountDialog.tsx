import { useEffect, useRef, useState } from 'react';
import { LogOut, UserRound, X } from 'lucide-react';
import { formatBeijingTime } from '../utils/beijingTime';

type AccountResult = { ok: boolean; error?: string; phone?: string };
type MembershipSummary = { memberships: Array<{ id: string; plan: { name: string }; expires_at: string }>; quotas: Array<{ entitlement_key: string; available: number; monthly_limit: number; reset_at: string }>; updated_at: string };
type LoginMode = 'password' | 'sms';

const accountCenterUrl = `${import.meta.env.VITE_ACCOUNT_WEB_ORIGIN?.trim() || 'https://emag.toutouapp.cn'}/account/`;

function sendAccountRequest(action: string, payload?: Record<string, string>) {
  return chrome.runtime.sendMessage({ type: 'ACCOUNT_REQUEST', action, payload }) as Promise<AccountResult>;
}

export function AccountDialog() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<LoginMode>('password');
  const [phone, setPhone] = useState('+86');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [membership, setMembership] = useState<MembershipSummary | null>(null);
  const sessionCheckId = useRef(0);

  useEffect(() => {
    if (!globalThis.chrome?.runtime?.sendMessage) return;
    let active = true;
    const refreshSession = async () => {
      const checkId = ++sessionCheckId.current;
      try {
        const result = await sendAccountRequest('me');
        if (!active || checkId !== sessionCheckId.current) return;
        setSignedIn(result.ok);
        if (!result.ok) setMembership(null);
        if (result.ok) window.dispatchEvent(new Event('account-session-updated'));
        if (result.phone) setPhone(result.phone);
      } catch {
        if (active && checkId === sessionCheckId.current) {
          setSignedIn(false);
          setMembership(null);
        }
      }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshSession();
    };
    void refreshSession();
    window.addEventListener('focus', refreshSession);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshSession);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !signedIn) return;
    let active = true;
    void sendAccountRequest('membership').then((result) => {
      if (active) setMembership(result.ok ? result as AccountResult & MembershipSummary : null);
    }).catch(() => { if (active) setMembership(null); });
    return () => { active = false; };
  }, [open, signedIn]);

  useEffect(() => {
    if (!message) return;
    const timeout = window.setTimeout(() => setMessage(''), 3200);
    return () => window.clearTimeout(timeout);
  }, [message]);

  useEffect(() => {
    const invalidateSession = () => {
      sessionCheckId.current += 1;
      setSignedIn(false);
      setMembership(null);
      setMessage('当前扩展登录状态已失效，请重新登录。');
    };
    window.addEventListener('account-session-invalidated', invalidateSession);
    return () => window.removeEventListener('account-session-invalidated', invalidateSession);
  }, []);

  async function run(action: () => Promise<AccountResult>, success: string) {
    setBusy(true);
    setMessage('');
    try {
      const result = await action();
      if (!result.ok) throw new Error(result.error ?? '账号请求失败。');
      setMessage(success);
      const checkId = ++sessionCheckId.current;
      const account = await sendAccountRequest('me');
      if (checkId === sessionCheckId.current) {
        setSignedIn(account.ok);
        if (!account.ok) setMembership(null);
        if (account.ok) window.dispatchEvent(new Event('account-session-updated'));
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : '账号服务暂时无法连接。'); }
    finally { setBusy(false); }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const payload: Record<string, string> = mode === 'password'
      ? { phone, password, device_name: 'Chrome 扩展', client_type: 'extension' }
      : { phone, code, device_name: 'Chrome 扩展', client_type: 'extension' };
    await run(() => sendAccountRequest(mode === 'password' ? 'password-login' : 'sms-login', payload), '登录成功。');
  }

  return <>
    <button className="text-button" onClick={() => setOpen(true)}><UserRound size={15}/>账号与会员</button>
    {open && <dialog className="account-dialog" open aria-labelledby="account-dialog-title" aria-modal="true">
      <button type="button" className="account-dialog-close" aria-label="关闭" onClick={() => setOpen(false)}><X size={18}/></button>
      <header className="account-dialog-heading">
        <h2 id="account-dialog-title">账号与会员</h2>
        {signedIn && <span className="account-signed-in">已登录</span>}
      </header>
      {signedIn ? <>
        {membership && <section className="account-membership-summary" aria-label="会员权益">
          {membership.quotas.map((quota) => {
            const progress = quota.monthly_limit > 0 ? Math.min(100, Math.max(0, quota.available / quota.monthly_limit * 100)) : 0;
            return <div className="account-quota-card" key={quota.entitlement_key}>
              <span className="account-visually-hidden" aria-hidden="true">{quota.entitlement_key === 'gpsr_translate' ? '三语翻译' : quota.entitlement_key}：可用 {quota.available} / {quota.monthly_limit}</span>
              <div className="account-quota-heading"><span>{quota.entitlement_key === 'gpsr_translate' ? '三语翻译' : quota.entitlement_key}</span><strong>{quota.available} / {quota.monthly_limit}</strong></div>
              <div className="account-quota-track" role="progressbar" aria-label={`${quota.entitlement_key === 'gpsr_translate' ? '三语翻译' : quota.entitlement_key}可用额度`} aria-valuemin={0} aria-valuemax={quota.monthly_limit} aria-valuenow={Math.min(quota.monthly_limit, Math.max(0, quota.available))}>
                <span style={{ width: `${progress}%` }}/>
              </div>
              <p className="account-quota-reset">重置：<time dateTime={quota.reset_at}>{formatBeijingTime(quota.reset_at)}</time>（北京时间）</p>
            </div>;
          })}
          <div className="account-plan-list" aria-label="会员套餐">
            {membership.memberships.length ? membership.memberships.map((item, index) => <div className={`account-plan-row${index === 0 ? ' current' : ''}`} key={item.id}>
              <span>{item.plan.name}</span><time dateTime={item.expires_at}>至 {formatBeijingTime(item.expires_at)}</time>
            </div>) : <p className="account-no-plan">当前没有生效的会员权益</p>}
          </div>
          <p className="account-updated">更新于 <time dateTime={membership.updated_at}>{formatBeijingTime(membership.updated_at)}</time>（北京时间）</p>
        </section>}
        <div className="account-dialog-actions">
          <a className="account-dialog-primary" href={accountCenterUrl} target="_blank" rel="noreferrer">打开官网用户中心</a>
          <button className="account-dialog-secondary" type="button" disabled={busy} onClick={() => void run(() => sendAccountRequest('logout'), '已退出此设备。')}><LogOut size={15}/>退出此设备</button>
        </div>
        <p className="account-dialog-footnote">设备管理和账号删除可在官网用户中心操作</p>
      </> : <><p>基础工具无需登录。登录用于使用账号权益。</p>
        <form onSubmit={(event) => void submit(event)}>
          <label>手机号（默认 +86）<input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+8613800138000" autoComplete="tel" required/></label>
          {mode === 'password' ? <label>密码<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required/></label>
            : <label>短信验证码<div className="account-code-row"><input value={code} onChange={(event) => setCode(event.target.value)} inputMode="numeric" pattern="\d{6}" maxLength={6} required/><button type="button" disabled={busy} onClick={() => void run(() => sendAccountRequest('challenge', { phone, purpose: 'login' }), '如请求有效，验证码已发送。')}>发送验证码</button></div></label>}
          <button className="account-dialog-primary" type="submit" disabled={busy}>{busy ? '处理中…' : '登录'}</button>
        </form>
        <div className="account-dialog-links">
          <button className="account-dialog-switch" type="button" onClick={() => { setMode(mode === 'password' ? 'sms' : 'password'); setCode(''); setMessage(''); }}>{mode === 'password' ? '使用短信验证码登录' : '使用密码登录'}</button>
          <a href={accountCenterUrl} target="_blank" rel="noreferrer">注册账号或重置密码</a>
        </div>
      </>}
      {message && <p className="account-dialog-toast" role="status">{message}</p>}
    </dialog>}
  </>;
}
