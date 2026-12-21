import { useRef, useState, type Ref } from 'react';
import { Copy, X } from 'lucide-react';

export const wechatDialogId = 'wechat-contact-dialog';
const wechatId = '18271482706';

export function WechatContactDialog({ dialogRef }: { dialogRef: Ref<HTMLDialogElement> }) {
  const [copyStatus, setCopyStatus] = useState('');
  const copyAttempt = useRef(0);

  async function copyWechatId() {
    const currentAttempt = ++copyAttempt.current;
    let message: string;
    try {
      await navigator.clipboard.writeText(wechatId);
      message = '微信号已复制。';
    } catch {
      message = '请长按或选中微信号手动复制。';
    }
    if (copyAttempt.current === currentAttempt) setCopyStatus(message);
  }

  return <dialog
    ref={dialogRef}
    id={wechatDialogId}
    className="wechat-dialog"
    aria-labelledby="wechat-contact-title"
    aria-describedby="wechat-contact-note"
    onClose={() => {
      // 关闭时使尚未返回的复制请求失效，避免重新打开后显示上一次的结果。
      copyAttempt.current++;
      setCopyStatus('');
    }}
    onClick={(event) => {
      const dialog = event.currentTarget;
      if (event.target !== dialog) return;
      const { left, right, top, bottom } = dialog.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
    }}
  >
    <button className="wechat-close" type="button" aria-label="关闭微信联系弹窗" onClick={(event) => event.currentTarget.closest('dialog')?.close()}>
      <X size={18} aria-hidden="true"/>
    </button>
    <h2 id="wechat-contact-title">微信联系与卖家交流</h2>
    <div className="wechat-qr-frame">
      <img src="./wechat-qr.png" width={636} height={644} alt="微信联系二维码"/>
    </div>
    <p className="wechat-number">微信号 <strong>【{wechatId}】</strong></p>
    <p className="wechat-note" id="wechat-contact-note">备注：eMAG 工具箱，可反馈问题或进卖家交流群</p>
    <button className="button button-primary wechat-copy" type="button" onClick={copyWechatId}>
      <Copy size={16} aria-hidden="true"/> 一键复制微信号
    </button>
    <p className="wechat-copy-status" role="status">{copyStatus}</p>
  </dialog>;
}
