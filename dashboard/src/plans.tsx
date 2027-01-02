import { useState } from 'react';
import { Alert, Button, Form, Input, InputNumber, Modal, Space, Table, Tag, Typography, message } from 'antd';
import { Plus } from 'lucide-react';
import { apiPath, type Api } from './api';
import { usePage } from './query';
import { ErrorNotice, MutationDialog, Pager, required } from './shared';
import { beijingInputToUtc, formatBeijingTime } from './time';

interface Plan {
  id: string;
  plan_code: string;
  version: number;
  name: string;
  entitlements: Record<string, { monthly_limit: number }>;
  published_at: string | null;
}

const plansPath = apiPath('/membership/plans');
const campaignsPath = apiPath('/membership/campaigns');

export function Plans({ api }: { api: Api }) {
  const plans = usePage<Plan>(api, plansPath);
  const [creating, setCreating] = useState(false);
  const [publishing, setPublishing] = useState<Plan>();
  const [notify, context] = message.useMessage();
  return (
    <section className="section">
      {context}
      <div className="section-heading"><h2>套餐版本</h2>
        <Button type="primary" icon={<Plus size={15} />} onClick={() => setCreating(true)}>创建套餐版本</Button>
      </div>
      <ErrorNotice message={plans.error} />
      <Table<Plan> rowKey="id" dataSource={plans.rows} loading={plans.loading} size="middle" pagination={false}
        scroll={{ x: 730 }} columns={[
          { title: '套餐', render: (_, row) => <><strong>{row.name}</strong><p className="muted">{row.plan_code} · v{row.version}</p></> },
          { title: '月额度', render: (_, row) => Object.entries(row.entitlements).map(([key, value]) => (
            <div key={key}>{key === 'gpsr_translate' ? '三语翻译' : key} · {value.monthly_limit}</div>
          )) },
          { title: '版本 ID', render: (_, row) => <Typography.Text copyable={{ text: row.id }}>{row.id}</Typography.Text> },
          { title: '状态', render: (_, row) => <Tag color={row.published_at ? 'success' : 'default'}>
            {row.published_at ? '已发布' : '草稿'}</Tag> },
          { title: '发布时间', render: (_, row) => row.published_at ? formatBeijingTime(row.published_at)
            : <Button type="link" onClick={() => setPublishing(row)}>发布</Button> },
        ]} />
      <Pager page={plans.page} hasMore={plans.hasMore} onChange={plans.setPage} />
      {creating && <MutationDialog<{ plan_code: string; name: string; monthly_limit: number; reason: string }>
        title="创建套餐版本" initialValues={{ monthly_limit: 0 }} onClose={() => setCreating(false)}
        onSubmit={async ({ monthly_limit, ...values }) => {
          await api(plansPath, { body: { ...values, entitlements: { gpsr_translate: { monthly_limit } } } });
          plans.setPage(1);
          plans.reload();
          void notify.success('已创建套餐草稿');
        }}>
        <Form.Item label="套餐标识" name="plan_code" rules={[required,
          { pattern: /^[a-z0-9_-]{2,64}$/, message: '请使用 2 至 64 位小写字母、数字、下划线或连字符。' }]}>
          <Input autoComplete="off" maxLength={64} />
        </Form.Item>
        <Form.Item label="套餐名称" name="name" rules={[required]}><Input maxLength={120} /></Form.Item>
        <Form.Item label="三语翻译月额度" name="monthly_limit" rules={[required]}>
          <InputNumber min={0} precision={0} className="wide-input" />
        </Form.Item>
      </MutationDialog>}
      {publishing && <MutationDialog title="发布套餐版本" context={<p>{publishing.name} · v{publishing.version}</p>}
        onClose={() => setPublishing(undefined)} onSubmit={async (body) => {
          await api(`${plansPath}/${publishing.id}/publish`, { body });
          plans.reload();
          void notify.success('套餐版本已发布');
        }} />}
    </section>
  );
}

interface Campaign {
  id: string;
  name: string;
  plan_version_id: string;
  starts_at: string;
  ends_at: string;
  total_limit: number;
  used_count: number;
  is_active: boolean;
}

interface CampaignInput {
  name: string;
  plan_version_id: string;
  duration_days: number;
  total_limit: number;
  code_count: number;
  starts_at: string;
  ends_at: string;
  reason: string;
}

export function Campaigns({ api }: { api: Api }) {
  const campaigns = usePage<Campaign>(api, campaignsPath);
  const [creating, setCreating] = useState(false);
  const [disabling, setDisabling] = useState<Campaign>();
  const [codes, setCodes] = useState<string[]>([]);
  return (
    <section className="section">
      <div className="section-heading"><h2>兑换活动</h2>
        <Button type="primary" icon={<Plus size={15} />} onClick={() => setCreating(true)}>创建兑换活动</Button>
      </div>
      <ErrorNotice message={campaigns.error} />
      <Table<Campaign> rowKey="id" dataSource={campaigns.rows} loading={campaigns.loading} size="middle" pagination={false}
        scroll={{ x: 820 }} columns={[
          { title: '活动', render: (_, row) => <><strong>{row.name}</strong><p className="muted">活动 ID {row.id}</p></> },
          { title: '有效期（北京时间）', render: (_, row) => <>{formatBeijingTime(row.starts_at)}<br />
            {formatBeijingTime(row.ends_at)}</> },
          { title: '已用 / 名额', render: (_, row) => `${row.used_count} / ${row.total_limit}` },
          { title: '状态', render: (_, row) => <Tag color={row.is_active ? 'success' : 'default'}>
            {row.is_active ? '启用' : '已停用'}</Tag> },
          { title: '操作', render: (_, row) => row.is_active &&
            <Button type="link" danger onClick={() => setDisabling(row)}>停用</Button> },
        ]} />
      <Pager page={campaigns.page} hasMore={campaigns.hasMore} onChange={campaigns.setPage} />
      {creating && <MutationDialog<CampaignInput> title="创建兑换活动"
        initialValues={{ duration_days: 30, total_limit: 1, code_count: 1 }} onClose={() => setCreating(false)}
        onSubmit={async (values) => {
          const result = await api<{ codes: string[] }>(campaignsPath, { body: { ...values,
            starts_at: beijingInputToUtc(values.starts_at), ends_at: beijingInputToUtc(values.ends_at) } });
          setCodes(result.codes);
          campaigns.setPage(1);
          campaigns.reload();
        }}>
        <Form.Item name="name" label="活动名称" rules={[required]}><Input maxLength={120} /></Form.Item>
        <Form.Item name="plan_version_id" label="已发布套餐版本 ID" rules={[required]}>
          <Input maxLength={36} placeholder="从套餐版本列表复制" />
        </Form.Item>
        <div className="form-pair">
          <Form.Item name="starts_at" label="开始时间（北京时间）" rules={[required]}><Input type="datetime-local" /></Form.Item>
          <Form.Item name="ends_at" label="截止时间（北京时间）" rules={[required]}><Input type="datetime-local" /></Form.Item>
        </div>
        <div className="form-numbers">
          <Form.Item name="duration_days" label="会员天数" rules={[required]}><InputNumber min={1} max={3650} precision={0} /></Form.Item>
          <Form.Item name="total_limit" label="兑换名额" rules={[required]}><InputNumber min={1} max={1000000} precision={0} /></Form.Item>
          <Form.Item name="code_count" label="码数量" rules={[required]}><InputNumber min={1} max={10000} precision={0} /></Form.Item>
        </div>
      </MutationDialog>}
      {codes.length > 0 && <Modal open title="兑换活动已创建" onCancel={() => setCodes([])} mask={{ closable: false }}
        footer={<Space><Typography.Text copyable={{ text: codes.join('\n') }}>复制全部</Typography.Text>
          <Button type="primary" onClick={() => setCodes([])}>关闭并清除</Button></Space>}>
        <Alert type="warning" showIcon title="兑换码仅在此处展示一次，请先安全保存。" />
        <pre className="redemption-codes">{codes.join('\n')}</pre>
      </Modal>}
      {disabling && <MutationDialog title="停用兑换活动" danger
        context={<p>停用后，卖家无法继续兑换「{disabling.name}」的代码。</p>} onClose={() => setDisabling(undefined)}
        onSubmit={async (body) => {
          await api(`${campaignsPath}/${disabling.id}/disable`, { body });
          campaigns.reload();
        }} />}
    </section>
  );
}
