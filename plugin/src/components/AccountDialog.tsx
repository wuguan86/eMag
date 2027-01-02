import { useEffect, useState } from 'react';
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

  useEffect(() => {
    if (!globalThis.chrome?.runtime?.sendMessage) return;
    void sendAccountRequest('me').then((result) => {
      setSignedIn(result.ok);
      if (result.ok) window.dispatchEvent(new Event('account-session-updated'));
      if (result.phone) setPhone(result.phone);
    }).catch(() => setSignedIn(false));
  }, [open]);

  useEffect(() => {
    if (!open || !signedIn) return;
    let active = true;
    void sendAccountRequest('membership').then((result) => {
      if (active) setMembership(result.ok ? result as AccountResult & MembershipSummary : null);
    }).catch(() => { if (active) setMembership(null); });
    return () => { active = false; };
  }, [open, signedIn]);

  async function run(action: () => Promise<AccountResult>, success: string) {
    setBusy(true);
    setMessage('');
    try {
      const result = await action();
      if (!result.ok) throw new Error(result.error ?? '账号请求失败。');
      setMessage(success);
      await sendAccountRequest('me').then((account) => {
        setSignedIn(account.ok);
        if (account.ok) window.dispatchEvent(new Event('account-session-updated'));
      });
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
    {open && <dialog className="account-dialog" open aria-labelledby="account-dialog-title">
      <button type="button" className="account-dialog-close" aria-label="关闭" onClick={() => setOpen(false)}><X size={18}/></button>
      <h2 id="account-dialog-title">账号与会员</h2>
      {signedIn ? <><p>此扩展设备已登录。设备管理和账号删除可在官网用户中心操作。</p>
        {membership && <section className="account-membership-summary" aria-label="会员权益">
          {membership.memberships.length ? membership.memberships.map((item) => <p key={item.id}>{item.plan.name} · 到期 <time dateTime={item.expires_at}>{formatBeijingTime(item.expires_at)}</time></p>) : <p>当前没有生效的会员权益</p>}
          {membership.quotas.map((quota) => <p key={quota.entitlement_key}>{quota.entitlement_key}：可用 {quota.available} / {quota.monthly_limit}，<time dateTime={quota.reset_at}>{formatBeijingTime(quota.reset_at)}</time> 重置</p>)}
          <p>更新于 <time dateTime={membership.updated_at}>{formatBeijingTime(membership.updated_at)}</time>（北京时间）</p>
        </section>}
        <button className="account-dialog-primary" type="button" disabled={busy} onClick={() => void run(() => sendAccountRequest('logout'), '已退出此设备。')}><LogOut size={15}/>退出此设备</button>
        <a href={accountCenterUrl} target="_blank" rel="noreferrer">打开官网用户中心</a>
      </> : <><p>基础工具无需登录。登录用于使用账号权益。</p>
        <form onSubmit={(event) => void submit(event)}>
          <label>手机号（默认 +86）<input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+8613800138000" autoComplete="tel" required/></label>
          {mode === 'password' ? <label>密码<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required/></label>
            : <label>短信验证码<div className="account-code-row"><input value={code} onChange={(event) => setCode(event.target.value)} inputMode="numeric" pattern="\d{6}" maxLength={6} required/><button type="button" disabled={busy} onClick={() => void run(() => sendAccountRequest('challenge', { phone, purpose: 'login' }), '如请求有效，验证码已发送。')}>发送验证码</button></div></label>}
          <button className="account-dialog-primary" type="submit" disabled={busy}>{busy ? '处理中…' : '登录'}</button>
        </form>
        <button className="account-dialog-switch" type="button" onClick={() => { setMode(mode === 'password' ? 'sms' : 'password'); setCode(''); setMessage(''); }}>{mode === 'password' ? '使用短信验证码登录' : '使用密码登录'}</button>
        <a href={accountCenterUrl} target="_blank" rel="noreferrer">注册账号或重置密码</a>
      </>}
      {message && <p role="status">{message}</p>}
    </dialog>}
  </>;
}
