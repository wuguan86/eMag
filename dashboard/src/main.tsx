import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, ConfigProvider, Form, Input, Menu, Spin, Tabs, Tag } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { Boxes, ClipboardCheck, LayoutDashboard, LogOut, ShieldCheck, UsersRound } from 'lucide-react';
import { apiPath, createApi, requestError, type Api } from './api';
import { Overview } from './overview';
import { ErrorNotice, required } from './shared';
import { formatBeijingTime } from './time';
import 'antd/dist/reset.css';
import './styles.css';

const UsersPage = lazy(() => import('./users').then(({ UsersPage }) => ({ default: UsersPage })));
const Plans = lazy(() => import('./plans').then(({ Plans }) => ({ default: Plans })));
const Campaigns = lazy(() => import('./plans').then(({ Campaigns }) => ({ default: Campaigns })));
const Adjustments = lazy(() => import('./adjustments').then(({ Adjustments }) => ({ default: Adjustments })));
const PendingQuotas = lazy(() => import('./adjustments').then(({ PendingQuotas }) => ({ default: PendingQuotas })));
const Audit = lazy(() => import('./audit').then(({ Audit }) => ({ default: Audit })));

const menus = [
  { key: 'overview', label: '工作台', icon: <LayoutDashboard size={18} /> },
  { key: 'users', label: '用户', icon: <UsersRound size={18} /> },
  { key: 'membership', label: '会员', icon: <Boxes size={18} /> },
  { key: 'audit', label: '审计与系统', icon: <ClipboardCheck size={18} /> },
];

const memberTabs = [
  { key: 'plans', label: '套餐版本' }, { key: 'campaigns', label: '兑换活动' },
  { key: 'adjustments', label: '会员调整' }, { key: 'quotas', label: '额度对账' },
];

function routeFromHash() {
  const [path, query] = location.hash.slice(1).split('?');
  const [, section, tab] = path.split('/');
  return {
    section: menus.find((item) => item.key === section)?.key ?? 'overview',
    tab: memberTabs.find((item) => item.key === tab)?.key ?? 'plans',
    userId: new URLSearchParams(query).get('user') ?? '',
  };
}

interface Session {
  expires_at: string;
}

interface Operator extends Session {
  id: string;
}

interface Credentials {
  username: string;
  password: string;
  totp_code: string;
}

function Brand() {
  return <div className="brand"><span className="brand-icon"><ShieldCheck size={21} /></span>
    <div><strong>eMAG 卖家工具箱</strong><span>运营后台</span></div></div>;
}

function Login({ onLogin, notice }: { onLogin: (operator: Operator) => void; notice: string }) {
  const [form] = Form.useForm<Credentials>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(notice);
  return (
    <main className="login-screen">
      <div className="login-content">
        <Brand />
        <section className="login-panel">
          <h1>管理员登录</h1>
          <p>使用管理员账号及身份验证器中的动态验证码。</p>
          <ErrorNotice message={error} />
          <Form form={form} layout="vertical" disabled={pending} onFinish={async (body) => {
            if (pending) return;
            setPending(true);
            setError('');
            try {
              const session = await createApi()<Session>(apiPath('/auth/login'), { body });
              const operator = await createApi()<Operator>(apiPath('/auth/me'));
              onLogin({ id: operator.id, expires_at: operator.expires_at ?? session.expires_at });
            } catch (failure) {
              setError(requestError(failure));
              form.resetFields(['password', 'totp_code']);
            } finally {
              setPending(false);
            }
          }}>
            <Form.Item name="username" label="管理员账号" rules={[required]}><Input autoComplete="username" maxLength={64} /></Form.Item>
            <Form.Item name="password" label="密码" rules={[required]}>
              <Input.Password autoComplete="current-password" maxLength={256} />
            </Form.Item>
            <Form.Item name="totp_code" label="动态验证码" rules={[required, {
              pattern: /^\d{6}$/, message: '请输入 6 位动态验证码。',
            }]}>
              <Input autoComplete="one-time-code" inputMode="numeric" maxLength={6} />
            </Form.Item>
            <Button block type="primary" htmlType="submit" loading={pending} size="large">登录</Button>
          </Form>
        </section>
      </div>
    </main>
  );
}

function MembershipPage({ api, tab, userId }: { api: Api; tab: string; userId: string }) {
  return (
    <>
      <header className="page-heading"><div><h1>会员</h1><p>管理套餐版本、兑换活动、会员权益和待核实额度。</p></div></header>
      <Tabs activeKey={tab} onChange={(key) => { location.hash = `/membership/${key}`; }} items={memberTabs} />
      {tab === 'plans' && <Plans api={api} />}
      {tab === 'campaigns' && <Campaigns api={api} />}
      {tab === 'adjustments' && <Adjustments key={userId} api={api} initialUser={userId} />}
      {tab === 'quotas' && <PendingQuotas api={api} />}
    </>
  );
}

const expiredNotice = '管理会话已失效，请重新登录。';

function Dashboard() {
  const [session, setSession] = useState<Operator>();
  const [notice, setNotice] = useState('');
  const [restoring, setRestoring] = useState(true);
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [route, setRoute] = useState(routeFromHash);
  const api = useMemo(() => createApi(undefined, () => {
    setNotice(expiredNotice);
    setSession(undefined);
  }), []);

  useEffect(() => {
    let cancelled = false;
    void createApi()<Operator>(apiPath('/auth/me')).then((operator) => {
      if (!cancelled) setSession(operator);
    }).catch((failure: unknown) => {
      if (!cancelled) setNotice(failure instanceof Error && 'status' in failure && failure.status === 401
        ? '' : requestError(failure));
    }).finally(() => {
      if (!cancelled) setRestoring(false);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const onRoute = () => setRoute(routeFromHash());
    window.addEventListener('hashchange', onRoute);
    return () => window.removeEventListener('hashchange', onRoute);
  }, []);

  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => {
      setNotice(expiredNotice);
      setSession(undefined);
    }, Math.max(0, Date.parse(session.expires_at) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [session]);

  if (restoring) {
    return <main className="login-screen"><Spin aria-label="正在验证管理员会话" /></main>;
  }

  if (!session) {
    return <Login notice={notice} onLogin={(operator) => {
      setNotice('');
      setLogoutError('');
      setSession(operator);
    }} />;
  }

  async function logout() {
    setLogoutError('');
    setLoggingOut(true);
    try {
      await api(apiPath('/auth/logout'), { body: {} });
      setNotice('');
      setSession(undefined);
    } catch (failure) {
      setLogoutError(requestError(failure));
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <Brand />
        <nav aria-label="管理导航">
          <Menu mode="inline" selectedKeys={[route.section]} onClick={({ key }) => { location.hash = `/${key}`; }} items={menus} />
        </nav>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="operator-session"><Tag color="blue">管理员</Tag>
            <span title={session.id}>会话到期 {formatBeijingTime(session.expires_at)}（北京时间）</span>
          </div>
          <Button icon={<LogOut size={16} />} onClick={() => { void logout(); }} loading={loggingOut}>退出登录</Button>
        </header>
        <main className="content" key={route.section}>
          <ErrorNotice message={logoutError} />
          <Suspense fallback={<Spin aria-label="正在加载页面" />}>
            {route.section === 'overview' && <Overview api={api} />}
            {route.section === 'users' && <UsersPage api={api} />}
            {route.section === 'membership' && <MembershipPage api={api} tab={route.tab} userId={route.userId} />}
            {route.section === 'audit' && <Audit api={api} />}
          </Suspense>
        </main>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <ConfigProvider locale={zhCN} button={{ autoInsertSpace: false }} theme={{ token: {
    colorPrimary: '#215fc0', colorText: '#152740', colorTextSecondary: '#50647f',
    colorBorder: '#ccd8e7', borderRadius: 7, fontFamily: 'Inter, "Microsoft YaHei UI", "PingFang SC", sans-serif',
  } }}>
    <Dashboard />
  </ConfigProvider>,
);
