import type { Ref } from 'react';
import { X } from 'lucide-react';

export const wechatDialogId = 'wechat-contact-dialog';

export function WechatContactDialog({ dialogRef }: { dialogRef: Ref<HTMLDialogElement> }) {
  return <dialog
    ref={dialogRef}
    id={wechatDialogId}
    className="wechat-dialog"
    aria-labelledby="wechat-contact-title"
    aria-describedby="wechat-contact-note"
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
    <p className="wechat-note" id="wechat-contact-note">备注：eMAG 工具箱，可反馈问题或咨询陪跑</p>
  </dialog>;
}
