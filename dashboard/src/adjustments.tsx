import { useState } from 'react';
import { Button, Form, Input, InputNumber, Select, Space, Table, Tag, message } from 'antd';
import { Search } from 'lucide-react';
import { apiPath, type Api } from './api';
import { usePage } from './query';
import { ErrorNotice, MutationDialog, Pager, required } from './shared';
import { formatBeijingTime } from './time';

interface Membership {
  id: string;
  source: 'gift' | 'compensation' | 'redeem';
  plan_version_id: string;
  status: 'active' | 'revoked';
  starts_at: string;
  expires_at: string;
}

const membershipPath = apiPath('/membership');
const sourceLabels = { gift: '赠送', compensation: '补偿', redeem: '兑换' };

function membershipStatus(row: Membership): string {
  if (row.status === 'revoked') return '已撤销';
  if (Date.parse(row.expires_at) <= Date.now()) return '已到期';
  return Date.parse(row.starts_at) > Date.now() ? '待生效' : '有效';
}

type Adjustment = { kind: 'grant' } | { kind: 'extend' | 'revoke'; member: Membership };

export function Adjustments({ api, initialUser }: { api: Api; initialUser: string }) {
  const [userId, setUserId] = useState(initialUser);
  return (
    <section className="section">
      <h2>会员权益流水</h2>
      <Form layout="vertical" className="filter-form" initialValues={{ user_id: userId }}
        onFinish={({ user_id }: { user_id: string }) => setUserId(user_id.trim())}>
        <Form.Item name="user_id" label="用户 ID" rules={[required]}><Input maxLength={36} /></Form.Item>
        <Form.Item><Button htmlType="submit" icon={<Search size={15} />}>查询流水</Button></Form.Item>
      </Form>
      {userId && <MemberHistory key={userId} userId={userId} api={api} />}
    </section>
  );
}

function MemberHistory({ userId, api }: { userId: string; api: Api }) {
  const items = usePage<Membership>(api, `${membershipPath}/users/${encodeURIComponent(userId)}`);
  const [action, setAction] = useState<Adjustment>();
  const [notify, context] = message.useMessage();
  const title = action?.kind === 'revoke' ? '撤销会员' : action?.kind === 'extend' ? '延长会员期限' : '赠送会员';
  return (
    <>
      {context}
      <ErrorNotice message={items.error} />
      {items.data && <div className="section-heading">
        <code>{userId}</code>
        <Button type="primary" onClick={() => setAction({ kind: 'grant' })}>赠送会员</Button>
      </div>}
      {!items.error && <Table<Membership> rowKey="id" dataSource={items.rows} loading={items.loading}
        size="middle" pagination={false} scroll={{ x: 900 }} columns={[
          { title: '会员记录', render: (_, row) => <><code>{row.id}</code><p className="muted">{sourceLabels[row.source]}</p></> },
          { title: '开始 / 到期（北京时间）', render: (_, row) => <>{formatBeijingTime(row.starts_at)}<br />
            {formatBeijingTime(row.expires_at)}</> },
          { title: '状态', render: (_, row) => <Tag color={membershipStatus(row) === '有效' ? 'success' : 'default'}>
            {membershipStatus(row)}</Tag> },
          { title: '操作', render: (_, row) => row.status === 'active' && <Space>
            <Button type="link" onClick={() => setAction({ kind: 'extend', member: row })}>延期</Button>
            <Button type="link" danger onClick={() => setAction({ kind: 'revoke', member: row })}>撤销</Button>
          </Space> },
        ]} />}
      <Pager page={items.page} hasMore={items.hasMore} onChange={items.setPage} />
      {action?.kind === 'grant' && <MutationDialog<{
        reason: string; plan_version_id: string; duration_days: number; source: 'gift' | 'compensation';
      }> title={title} onClose={() => setAction(undefined)} initialValues={{ duration_days: 30, source: 'gift' }}
        context={<p>目标用户 <code>{userId}</code></p>}
        onSubmit={async (values) => {
          await api(`${membershipPath}/grants`, { body: { ...values, user_id: userId } });
          items.setPage(1);
          items.reload();
          void notify.success('已发放会员权益');
        }}>
        <Form.Item name="plan_version_id" label="已发布套餐版本 ID" rules={[required]}>
          <Input maxLength={36} placeholder="从套餐版本列表复制" />
        </Form.Item>
        <Form.Item name="source" label="发放方式" rules={[required]}>
          <Select options={[{ value: 'gift', label: '赠送' }, { value: 'compensation', label: '补偿' }]} />
        </Form.Item>
        <Form.Item name="duration_days" label="会员天数" rules={[required]}><InputNumber min={1} max={3650} precision={0} /></Form.Item>
      </MutationDialog>}
      {action && action.kind !== 'grant' && <MutationDialog<{ reason: string; days?: number }>
        title={title} context={<p>会员记录 <code>{action.member.id}</code></p>}
        danger={action.kind === 'revoke'} onClose={() => setAction(undefined)}
        onSubmit={async (values) => {
          await api(`${membershipPath}/${action.member.id}/change`, { body: { ...values, action: action.kind } });
          items.reload();
          void notify.success(`${title}成功`);
        }}>
        {action.kind === 'extend' && <Form.Item name="days" label="延长天数" rules={[required]}>
          <InputNumber min={1} max={3650} precision={0} />
        </Form.Item>}
      </MutationDialog>}
    </>
  );
}

interface PendingQuota {
  id: string;
  user_id: string;
  entitlement_key: string;
  units: number;
  updated_at: string;
  reset_at: string;
}

export function PendingQuotas({ api }: { api: Api }) {
  const endpoint = apiPath('/quotas/pending');
  const items = usePage<PendingQuota>(api, endpoint);
  const [selected, setSelected] = useState<PendingQuota>();
  const [notify, context] = message.useMessage();
  return (
    <section className="section">
      {context}
      <div className="section-heading"><h2>待核实额度</h2><Button onClick={items.reload}>刷新</Button></div>
      <ErrorNotice message={items.error} />
      <Table<PendingQuota> rowKey="id" dataSource={items.rows} loading={items.loading} size="middle" pagination={false}
        scroll={{ x: 950 }} columns={[
          { title: '流水 / 用户 ID', render: (_, row) => <><code>{row.id}</code><br /><code>{row.user_id}</code></> },
          { title: '权益', render: (_, row) => row.entitlement_key === 'gpsr_translate' ? '三语翻译' : row.entitlement_key },
          { title: '预占额度', dataIndex: 'units' },
          { title: '更新时间', render: (_, row) => formatBeijingTime(row.updated_at) },
          { title: '额度周期重置', render: (_, row) => formatBeijingTime(row.reset_at) },
          { title: '操作', render: (_, row) => <Button type="link" onClick={() => setSelected(row)}>对账</Button> },
        ]} locale={{ emptyText: items.error ? '额度列表不可用' : '暂无待核实额度' }} />
      <Pager page={items.page} hasMore={items.hasMore} onChange={items.setPage} />
      {selected && <MutationDialog<{ reason: string; status: 'success' | 'failed'; actual_units?: number }>
        title="处理待核实额度" context={<p>流水 <code>{selected.id}</code> · 预占 {selected.units} 次</p>}
        onClose={() => setSelected(undefined)}
        onSubmit={async ({ status, reason, actual_units }) => {
          await api(`${endpoint}/${selected.id}/reconcile`, {
            body: { status, reason, actual_units: status === 'success' ? actual_units : undefined },
          });
          items.setPage(1);
          items.reload();
          void notify.success('额度对账已完成');
        }}>
        <Form.Item name="status" label="核实结果" rules={[required]}>
          <Select options={[{ value: 'success', label: '成功，结算额度' }, { value: 'failed', label: '明确失败，释放额度' }]} />
        </Form.Item>
        <Form.Item noStyle shouldUpdate={(previous, current) => previous.status !== current.status}>
          {({ getFieldValue }) => getFieldValue('status') === 'success' ? (
            <Form.Item name="actual_units" label="实际消耗" extra="留空时按预占额度结算。">
              <InputNumber min={0} max={selected.units} precision={0} className="wide-input" />
            </Form.Item>
          ) : null}
        </Form.Item>
      </MutationDialog>}
    </section>
  );
}
