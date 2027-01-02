import { Alert, Button, Space, Tag } from 'antd';
import { Activity, ClipboardList, RefreshCw, Users } from 'lucide-react';
import { apiPath, createApi, type Api } from './api';
import { useResource } from './query';
import { formatBeijingTime } from './time';

const publicApi = createApi();
interface OverviewData {
  active_members: number;
  pending_quota: number;
  updated_at: string;
}

export function ServiceHealth() {
  const health = useResource<{ status: string }>(publicApi, '/health');
  const status = health.data?.status === 'ok' ? '正常' : health.loading ? '检测中' : '不可用';
  return (
    <section className="section health-panel">
      <Space size={10}><Activity size={18} /><h2>API 服务状态</h2></Space>
      <div className="health-body">
        <div><Tag color={status === '正常' ? 'success' : status === '不可用' ? 'error' : 'processing'}>{status}</Tag>
          <p className="muted">来源 /health · {health.loadedAt ? formatBeijingTime(health.loadedAt) : '暂无检查时间'} · 北京时间</p>
        </div>
        <Button icon={<RefreshCw size={14} />} onClick={health.reload}>重新检测</Button>
      </div>
    </section>
  );
}

export function Overview({ api }: { api: Api }) {
  const overview = useResource<OverviewData>(api, apiPath('/overview'));
  return (
    <>
      <header className="page-heading">
        <div><h1>运营工作台</h1><p>查看会员权益、额度异常和服务状态。</p></div>
        <Button icon={<RefreshCw size={14} />} onClick={overview.reload} loading={overview.loading}>刷新概况</Button>
      </header>
      <section className="section">
        <h2>会员与额度概况</h2>
        {overview.error && <Alert showIcon type="warning" title={overview.error} />}
        <div className="metrics">
          <div className="metric">
            <span><Users size={16} /> 有效会员</span>
            <strong>{overview.data?.active_members.toLocaleString('zh-CN') ?? (overview.loading ? '…' : '不可用')}</strong>
            <p>当前权益有效的启用卖家</p>
          </div>
          <div className="metric">
            <span><ClipboardList size={16} /> 待核实额度</span>
            <strong>{overview.data?.pending_quota.toLocaleString('zh-CN') ?? (overview.loading ? '…' : '不可用')}</strong>
            <a href="#/membership/quotas">查看待核实流水</a>
          </div>
        </div>
        <p className="muted">来源 会员与额度账本 · {overview.data ? formatBeijingTime(overview.data.updated_at) : '暂无更新时间'} · 北京时间</p>
      </section>
      <ServiceHealth />
    </>
  );
}
