import { useState, type ReactNode } from 'react';
import { Alert, Button, Form, Input, Modal, Space } from 'antd';
import { requestError } from './api';

export function ErrorNotice({ message }: { message?: string }) {
  return message ? <Alert type="error" showIcon title={message} role="alert" /> : null;
}

export function Pager({ page, hasMore, onChange }: {
  page: number;
  hasMore: boolean;
  onChange: (page: number) => void;
}) {
  return (page > 1 || hasMore) && (
    <Space className="pager">
      <Button disabled={page === 1} onClick={() => onChange(page - 1)}>上一页</Button>
      <span>第 {page} 页</span>
      <Button disabled={!hasMore} onClick={() => onChange(page + 1)}>下一页</Button>
    </Space>
  );
}

export const required = { required: true, message: '请填写此项。' };

interface MutationProps<T extends { reason: string }> {
  title: string;
  context?: ReactNode;
  children?: ReactNode;
  initialValues?: Partial<T>;
  danger?: boolean;
  onClose: () => void;
  onSubmit: (values: T) => Promise<void>;
}

export function MutationDialog<T extends { reason: string }>({
  title, context, children, initialValues, danger, onClose, onSubmit,
}: MutationProps<T>) {
  const [form] = Form.useForm<T>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal open title={title} okText="确认提交" cancelText="取消" onOk={() => form.submit()}
      onCancel={onClose} closable={!pending} keyboard={!pending} mask={{ closable: false }}
      okButtonProps={{ danger }} cancelButtonProps={{ disabled: pending }} confirmLoading={pending}>
      <div className="dialog-body">
        {context}
        <ErrorNotice message={error} />
        <Form form={form} layout="vertical" initialValues={initialValues} disabled={pending} onFinish={async (values) => {
          if (pending) return;
          setPending(true);
          setError('');
          try {
            await onSubmit({ ...values, reason: values.reason.trim() });
            onClose();
          } catch (failure) {
            setError(requestError(failure));
          } finally {
            setPending(false);
          }
        }}>
          {children}
          <Form.Item name="reason" label="操作原因" rules={[required, {
            validator: (_, value: string | undefined) => (value?.trim().length ?? 0) >= 3
              ? Promise.resolve() : Promise.reject(new Error('请填写至少 3 个字符。')),
          }]}>
            <Input.TextArea maxLength={500} rows={3} placeholder="填写依据，请避免输入手机号、凭据或业务正文" />
          </Form.Item>
        </Form>
      </div>
    </Modal>
  );
}
