import { useState } from 'react';
import { Button, Descriptions, Form, Input, Select, Space, Table, Tag, message } from 'antd';
import { Search } from 'lucide-react';
import { apiPath, requestError, type Api } from './api';
import { usePage } from './query';
import { ErrorNotice, MutationDialog, Pager, required } from './shared';
import { formatBeijingTime } from './time';

interface UserSummary {
  id: string;
  masked_phone: string | null;
  status: 'active' | 'disabled' | 'deleted';
  membership_status: 'active' | 'inactive';
  membership_expires_at: string | null;
}

interface Device {
  id: string;
  client_type: string;
  created_at: string;
  last_used_at: string;
  expires_at: string;
}

interface Lookup {
  by: 'phone' | 'id';
  value: string;
}

type UserAction =
  | { kind: 'status'; active: boolean }
  | { kind: 'session'; id?: string };

const statusLabels = { active: '启用', disabled: '已停用', deleted: '已删除' };

export function UsersPage({ api }: { api: Api }) {
  const [form] = Form.useForm<Lookup>();
  const method = Form.useWatch('by', form);
  const [member, setMember] = useState<UserSummary>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  return (
    <>
      <header className="page-heading"><div><h1>用户</h1><p>查询卖家账号、当前会员权益和活动设备。</p></div></header>
      <section className="section">
        <h2>查找用户</h2>
        <Form form={form} layout="vertical" className="filter-form" initialValues={{ by: 'phone' }} disabled={pending}
          onFinish={async (lookup) => {
            setMember(undefined);
            setPending(true);
            setError('');
            try {
              setMember(await api<UserSummary>(apiPath('/users/lookup'), { body: lookup }));
              form.resetFields(['value']);
            } catch (failure) {
              setError(requestError(failure));
            } finally {
              setPending(false);
            }
          }}>
          <Form.Item name="by" label="查询方式">
            <Select options={[{ value: 'phone', label: '手机号' }, { value: 'id', label: '用户 ID' }]} />
          </Form.Item>
          <Form.Item name="value" label={method === 'id' ? '用户 ID' : '手机号'} rules={[required]}>
            <Input autoComplete="off" maxLength={36}
              placeholder={method === 'id' ? '输入完整用户 ID' : '例如 +86 138 0000 0000'} />
          </Form.Item>
          <Form.Item><Button htmlType="submit" type="primary" loading={pending} icon={<Search size={15} />}>查询</Button></Form.Item>
        </Form>
        <ErrorNotice message={error} />
      </section>
      {member && <UserDetails key={member.id} member={member} api={api} updateMember={setMember} />}
    </>
  );
}

function UserDetails({ member, api, updateMember }: {
  member: UserSummary;
  api: Api;
  updateMember: (member: UserSummary) => void;
}) {
  const endpoint = apiPath(`/users/${member.id}`);
  const devices = usePage<Device>(api, `${endpoint}/sessions`);
  const [action, setAction] = useState<UserAction>();
  const [notify, notifyContext] = message.useMessage();
  const title = action?.kind === 'status' ? (action.active ? '恢复账号' : '停用账号')
    : action?.id ? '撤销设备会话' : '撤销全部会话';

  return (
    <>
      {notifyContext}
      <section className="section">
        <div className="section-heading">
          <h2>账号摘要</h2>
          <Space wrap>
            <a href={`#/membership/adjustments?user=${member.id}`}>查看会员流水</a>
            {member.status !== 'deleted' && <Button danger={member.status === 'active'}
              onClick={() => setAction({ kind: 'status', active: member.status !== 'active' })}>
              {member.status === 'active' ? '停用账号' : '恢复账号'}
            </Button>}
          </Space>
        </div>
        <Descriptions column={{ xs: 1, sm: 2 }}>
          <Descriptions.Item label="用户 ID"><code>{member.id}</code></Descriptions.Item>
          <Descriptions.Item label="手机号">{member.masked_phone ?? '—'}</Descriptions.Item>
          <Descriptions.Item label="账号状态"><Tag color={member.status === 'active' ? 'success' : 'default'}>
            {statusLabels[member.status]}
          </Tag></Descriptions.Item>
          <Descriptions.Item label="会员权益">{member.membership_status === 'active' ? '有效' : '无有效权益'}</Descriptions.Item>
          <Descriptions.Item label="会员到期（北京时间）">
            {member.membership_expires_at ? formatBeijingTime(member.membership_expires_at) : '—'}
          </Descriptions.Item>
        </Descriptions>
      </section>
      <section className="section">
        <div className="section-heading">
          <h2>活动设备会话</h2>
          <Button danger disabled={!devices.rows.length} onClick={() => setAction({ kind: 'session' })}>撤销全部会话</Button>
        </div>
        <ErrorNotice message={devices.error} />
        <Table<Device> rowKey="id" size="middle" pagination={false} loading={devices.loading} dataSource={devices.rows}
          scroll={{ x: 640 }} columns={[
            { title: '设备类型', render: (_, row) => row.client_type === 'extension' ? '浏览器插件' : '官网浏览器' },
            { title: '创建时间', render: (_, row) => formatBeijingTime(row.created_at) },
            { title: '最近活动', render: (_, row) => formatBeijingTime(row.last_used_at) },
            { title: '到期时间', render: (_, row) => formatBeijingTime(row.expires_at) },
            { title: '操作', render: (_, row) => <Button type="link" danger
              onClick={() => setAction({ kind: 'session', id: row.id })}>撤销</Button> },
          ]} locale={{ emptyText: devices.error ? '会话列表不可用' : '暂无活动会话' }} />
        <Pager page={devices.page} hasMore={devices.hasMore} onChange={devices.setPage} />
      </section>
      {action && <MutationDialog title={title} danger={action.kind === 'session' || !action.active}
        context={<p>{action.kind === 'status'
          ? action.active ? '恢复后，卖家需要重新登录。' : '停用会立即撤销该卖家的全部活动会话。'
          : action.id ? `设备会话 ${action.id}` : '卖家需要在所有已撤销的设备上重新登录。'}</p>}
        onClose={() => setAction(undefined)}
        onSubmit={async ({ reason }) => {
          if (action.kind === 'status') {
            const result = await api<{ status: UserSummary['status'] }>(`${endpoint}/status`,
              { body: { active: action.active, reason } });
            updateMember({ ...member, status: result.status });
          } else {
            await api(`${endpoint}/sessions/revoke`, { body: { session_id: action.id, reason } });
          }
          devices.setPage(1);
          devices.reload();
          void notify.success(`${title}成功`);
        }} />}
    </>
  );
}
