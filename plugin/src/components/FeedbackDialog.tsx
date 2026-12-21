import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { feedbackConfig, getExtensionVersion } from '../config/feedback';
// 商品页内嵌侧栏使用本地图片数据，兼容商品页对图片来源的限制。
import wechatQr from '../assets/wechat-qr.png?inline';

const wechatId = '18271482706';
const contactLabels = { email: '邮箱', wechat: '微信号' };
type ContactMethod = keyof typeof contactLabels;
type CopyStatus = { method: ContactMethod; result: 'success' | 'error' };

export function FeedbackDialog({ onClose, title = '问题反馈 / 功能定制', intro, showWechat = false }: {
  onClose: () => void;
  title?: string;
  intro?: string;
  showWechat?: boolean;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [copyStatus, setCopyStatus] = useState<CopyStatus | null>(null);
  const copyAttempt = useRef(0);
  const copiedMethod = copyStatus?.result === 'success' ? copyStatus.method : null;
  const { email } = feedbackConfig;

  async function copyContact(method: ContactMethod, value: string) {
    const currentAttempt = ++copyAttempt.current;
    let result: CopyStatus['result'] = 'success';
    try {
      // 仅在用户主动点击复制时写入联系信息。
      await navigator.clipboard.writeText(value);
    } catch (error) {
      console.warn(`复制${contactLabels[method]}失败，请手动复制。`, error);
      result = 'error';
    }
    if (copyAttempt.current === currentAttempt) setCopyStatus({ method, result });
  }

  let copyMessage = '';
  if (copyStatus?.result === 'error') copyMessage = `复制失败，请手动复制${contactLabels[copyStatus.method]}。`;
  if (copiedMethod === 'email') copyMessage = '联系邮箱已复制。';

  useEffect(() => {
    const current = dialog.current!;
    const previousFocus = current.getRootNode() instanceof ShadowRoot
      ? (current.getRootNode() as ShadowRoot).activeElement : document.activeElement;
    const focusable = () => [...current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')];
    focusable()[0]?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // 原生监听器先于抽屉处理按键，关闭反馈时不会同时收起抽屉。
        event.preventDefault(); event.stopPropagation(); onClose();
      } else if (event.key === 'Tab') {
        const elements = focusable();
        const active = current.getRootNode() instanceof ShadowRoot ? (current.getRootNode() as ShadowRoot).activeElement : document.activeElement;
        const index = elements.indexOf(active as HTMLElement);
        event.preventDefault();
        elements[(index + (event.shiftKey ? -1 : 1) + elements.length) % elements.length]?.focus();
      }
    };
    current.addEventListener('keydown', handleKey);
    return () => {
      current.removeEventListener('keydown', handleKey);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [onClose]);
  return <div className="feedback-backdrop">
    <div ref={dialog} className="feedback-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className="feedback-heading"><h2 id={titleId}>{title}</h2><button className="icon-button" aria-label="关闭反馈" onClick={onClose}><X size={18}/></button></div>
      {intro ? <p>{intro}</p> : <p>欢迎反馈使用问题，或咨询 <strong>eMAG 定制开发</strong>。</p>}
      <dl className="feedback-details">
        <div><dt>联系邮箱</dt><dd className="feedback-email">{email ? <>
          <a href={`mailto:${email}`}>{email}</a>
          <button type="button" className="feedback-copy" onClick={() => copyContact('email', email)}>{copiedMethod === 'email' ? '已复制' : '复制'}</button>
        </> : '待配置'}</dd></div>
        <div><dt>当前版本</dt><dd>{getExtensionVersion()}</dd></div>
      </dl>
      {showWechat && <div className="feedback-wechat">
        <img className="feedback-wechat-qr" src={wechatQr} alt="微信联系二维码" width={636} height={644}/>
        <div className="feedback-wechat-info">
          <p>微信号 <strong>{wechatId}</strong></p>
          <button type="button" className="feedback-copy" aria-label={copiedMethod === 'wechat' ? '微信号已复制' : '复制微信号'} onClick={() => copyContact('wechat', wechatId)}>
            {copiedMethod === 'wechat' ? '已复制' : '复制微信号'}
          </button>
          <p>备注：eMAG 工具箱，可反馈问题或进卖家交流群</p>
        </div>
      </div>}
      {(email || showWechat) && <p className={copyMessage ? 'helper' : undefined} role="status">{copyMessage}</p>}
      <p className="helper">表单保存在本机；翻译和图搜会发送所需品名或图片。</p>
      <p className="helper">独立第三方卖家辅助工具，eMAG、1688 的商标归各自权利人所有。</p>
    </div>
  </div>;
}
