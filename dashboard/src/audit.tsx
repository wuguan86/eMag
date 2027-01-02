import { useState } from 'react';
import { Button, Descriptions, Form, Input, Select, Table } from 'antd';
import { Search } from 'lucide-react';
import { apiPath, type Api } from './api';
import { ServiceHealth } from './overview';
import { usePage } from './query';
import { ErrorNotice, Pager } from './shared';
import { beijingInputToUtc, formatBeijingTime } from './time';

type Summary = Record<string, string | number | boolean>;

interface AuditRecord {
  id: string;
  actor_id: string;
  action: string;
  reason: string;
  before: Summary;
  after: Summary;
  created_at: string;
}

const actions: Record<string, string> = {
  'session.logout': '退出会话', 'session.revoke': '卖家撤销设备', 'session.revoke_all': '卖家撤销全部设备',
  'account.deleted': '卖家删除账号', 'account.disable': '停用账号', 'account.restore': '恢复账号',
  'account.session.revoke': '管理员撤销设备', 'account.session.revoke_all': '管理员撤销全部设备',
  'membership.plan.create': '创建套餐版本', 'membership.plan.publish': '发布套餐版本',
  'membership.campaign.create': '创建兑换活动', 'membership.campaign.disable': '停用兑换活动',
  'membership.redeem': '兑换会员', 'membership.gift': '赠送会员', 'membership.compensation': '补偿会员',
  'membership.extend': '延长会员期限', 'membership.revoke': '撤销会员', 'quota.reconcile': '额度对账',
};

const fields: Record<string, string> = {
  user_id: '用户 ID', session_id: '会话 ID', plan_version_id: '套餐版本 ID', campaign_id: '活动 ID',
  membership_id: '会员记录 ID', ledger_id: '额度流水 ID', starts_at: '开始时间', expires_at: '到期时间',
  published_at: '发布时间', version: '版本', used_count: '已用名额', code_count: '兑换码数量',
  revoked_count: '撤销会话数', units: '流水额度', reserved: '已预占', consumed: '已结算',
  session_revoked: '会话已撤销', session_active: '活动会话', all_sessions_active: '全部会话有效',
  account_active: '账号启用', is_active: '启用', status: '状态',
};

const statuses: Record<string, string> = {
  active: '有效或启用', disabled: '已停用', deleted: '已删除', revoked: '已撤销',
  pending_review: '待核实', success: '已结算', failed: '明确失败，额度已释放',
};

function SummaryDetails({ summary }: { summary: Summary }) {
  return Object.keys(summary).length ? (
    <Descriptions size="small" column={1} items={Object.entries(summary).map(([key, value]) => ({
      key,
      label: fields[key] ?? key,
      children: typeof value === 'boolean' ? (value ? '是' : '否') : typeof value === 'string'
        ? (key.endsWith('_at') ? formatBeijingTime(value) : key === 'status' ? statuses[value] : value) : value,
    }))} />
  ) : <p className="muted">—</p>;
}

function recordTarget(action: string, values: Summary): string {
  if (action === 'membership.plan.create' || action === 'membership.plan.publish') {
    const planId = values.plan_version_id;
    return typeof planId === 'string' ? planId : '—';
  }
  const target = ['ledger_id', 'membership_id', 'campaign_id', 'plan_version_id', 'session_id', 'user_id']
    .find((key) => values[key]);
  return target ? String(values[target]) : '—';
}

interface Filters {
  start?: string;
  end?: string;
  actor_id?: string;
  action?: string;
}

export function Audit({ api }: { api: Api }) {
  const [filters, setFilters] = useState({ search: '', version: 0 });
  return (
    <>
      <header className="page-heading"><div><h1>审计与系统</h1><p>核对管理员操作、权益变更及 API 服务状态。</p></div></header>
      <section className="section">
        <h2>操作审计</h2>
        <Form<Filters> layout="vertical" className="filter-form audit-filters" onFinish={(values) => {
          const query = new URLSearchParams();
          if (values.start) query.set('start', beijingInputToUtc(values.start));
          if (values.end) query.set('end', beijingInputToUtc(values.end));
          if (values.actor_id?.trim()) query.set('actor_id', values.actor_id.trim());
          if (values.action) query.set('action', values.action);
          setFilters((previous) => ({ search: query.toString(), version: previous.version + 1 }));
        }}>
          <Form.Item name="start" label="开始时间"><Input type="datetime-local" /></Form.Item>
          <Form.Item name="end" label="截止时间"><Input type="datetime-local" /></Form.Item>
          <Form.Item name="actor_id" label="操作者 ID"><Input maxLength={36} /></Form.Item>
          <Form.Item name="action" label="操作类型">
            <Select allowClear options={Object.entries(actions).map(([value, label]) => ({ label, value }))} />
          </Form.Item>
          <Form.Item><Button htmlType="submit" type="primary" icon={<Search size={15} />}>筛选</Button></Form.Item>
        </Form>
        <p className="muted">北京时间 · 默认查最近 7 天，单次最多 90 天。</p>
        <AuditTable key={filters.version} api={api} path={apiPath(`/audit?${filters.search}`)} />
      </section>
      <ServiceHealth />
    </>
  );
}

function AuditTable({ api, path }: { api: Api; path: string }) {
  const logs = usePage<AuditRecord>(api, path);
  return (
    <>
      <ErrorNotice message={logs.error} />
      <Table<AuditRecord> rowKey="id" dataSource={logs.rows} loading={logs.loading} size="middle" pagination={false}
        scroll={{ x: 'max-content' }} columns={[
          { title: '操作时间', width: 155, render: (_, row) => formatBeijingTime(row.created_at) },
          { title: '操作', width: 125, render: (_, row) => actions[row.action] ?? row.action },
          { title: '操作者 ID', width: 245, responsive: ['md'], dataIndex: 'actor_id' },
          { title: '目标 ID', width: 245, responsive: ['md'], render: (_, row) => recordTarget(row.action, row.after) },
          { title: '原因', width: 230, responsive: ['md'], render: (_, row) => <p className="audit-reason">{row.reason}</p> },
        ]} expandable={{ expandedRowRender: (row) => (
          <div className="audit-summary">
            <p className="muted">操作者 ID <code>{row.actor_id}</code></p>
            <p className="audit-full-reason">原因 {row.reason}</p>
            <div className="form-pair">
              <div><h3>变更前</h3><SummaryDetails summary={row.before} /></div>
              <div><h3>操作结果</h3><SummaryDetails summary={row.after} /></div>
            </div>
          </div>
        ) }} locale={{ emptyText: logs.error ? '审计列表不可用' : '此范围内暂无审计记录' }} />
      <Pager page={logs.page} hasMore={logs.hasMore} onChange={logs.setPage} />
    </>
  );
}
