interface QueueImageJobMessage {
  type: 'QUEUE_1688_IMAGE_SEARCH';
  jobId: string;
  fileName: string;
  imageBase64: string;
}

interface ImageJob {
  jobId: string;
  fileName: string;
  imageBase64: string;
  expiresAt: number;
}

interface AccountRequestMessage {
  type: 'ACCOUNT_REQUEST';
  action: 'challenge' | 'password-login' | 'sms-login' | 'logout' | 'me' | 'membership';
  payload?: Record<string, string>;
}

import { handleGpsrNameRequest } from './utils/gpsrTranslationProxy';
import { readAccountRequestError } from './utils/accountResponse';
import { emagMarketFromUrl } from './utils/emagMarket';
import { productIdFromUrl } from './utils/structuredProduct';
import { listingMarketFromUrl } from './content/listing/listingRoute';

void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false })
  .catch((error: unknown) => console.warn('设置工具栏侧边栏入口失败。', error));

chrome.action.onClicked.addListener((tab) => {
  if (tab.id === undefined) return;
  if (tab.url?.startsWith('https://') && productIdFromUrl(tab.url)) {
    void chrome.tabs.sendMessage(tab.id, { type: 'OPEN_TOOLKIT_DRAWER' })
      .catch((error: unknown) => console.warn('商品页卖家助手尚未就绪，请刷新商品页后重试。', error));
    return;
  }
  void chrome.sidePanel.open({ tabId: tab.id })
    .catch((error: unknown) => console.warn('无法打开卖家工具侧边栏。', error));
});

const jobKey = (id: string) => `emag.image-search.${id}`;
const validId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id);
const accountTokenKey = 'emag.account.session';

async function handleAccountRequest(message: AccountRequestMessage): Promise<Record<string, unknown>> {
  const origin = import.meta.env.VITE_ACCOUNT_API_ORIGIN?.trim();
  if (!origin) return { ok: false, error: '账号服务尚未配置。' };
  await chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  const stored = await chrome.storage.session.get(accountTokenKey);
  const token = stored[accountTokenKey] as string | undefined;
  const paths = { challenge: '/challenge', 'password-login': '/login/password', 'sms-login': '/login/sms', logout: '/logout', me: '/me', membership: '/membership/me' };
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const accountPath = message.action === 'membership' ? '/api/v1/membership/me' : `/api/v1/auth${paths[message.action]}`;
  const response = await fetch(`${origin}${accountPath}`, {
    method: message.action === 'me' || message.action === 'membership' ? 'GET' : 'POST', headers,
    body: message.action === 'me' || message.action === 'membership' || message.action === 'logout' ? undefined : JSON.stringify(message.payload ?? {}),
    // 扩展账号统一使用 Bearer 会话，避免误用网站 Cookie 导致面板、翻译和退出状态不一致。
    credentials: 'omit',
  });
  if (!response.ok) {
    return { ok: false, error: await readAccountRequestError(response) };
  }
  if (message.action === 'logout') {
    await chrome.storage.session.remove(accountTokenKey);
    return { ok: true };
  }
  const result = response.status === 204 ? {} : await response.json() as Record<string, unknown>;
  if (message.action === 'password-login' || message.action === 'sms-login') {
    const nextToken = result.access_token;
    if (typeof nextToken !== 'string') return { ok: false, error: '登录结果无效，请重试。' };
    await chrome.storage.session.set({ [accountTokenKey]: nextToken });
    delete result.access_token;
  }
  return { ok: true, ...result };
}

function senderHost(sender: chrome.runtime.MessageSender): string | null {
  try { return sender.url ? new URL(sender.url).hostname : null; }
  catch { return null; }
}

function isQueueMessage(message: unknown): message is QueueImageJobMessage {
  if (!message || typeof message !== 'object') return false;
  const candidate = message as Partial<QueueImageJobMessage>;
  return candidate.type === 'QUEUE_1688_IMAGE_SEARCH'
    && validId(candidate.jobId)
    && typeof candidate.fileName === 'string'
    && /^emag-[a-z0-9_-]+\.jpg$/i.test(candidate.fileName)
    && typeof candidate.imageBase64 === 'string'
    && candidate.imageBase64.length > 0
    && candidate.imageBase64.length <= 7_000_000;
}

chrome.runtime.onMessage.addListener((message: unknown, sender, respond) => {
  const host = senderHost(sender);
  const emagMarket = sender.url ? emagMarketFromUrl(sender.url) : null;

  if (typeof message === 'object' && message !== null && 'type' in message
    && message.type === 'ACCOUNT_REQUEST') {
    const extensionPage = sender.url?.startsWith(chrome.runtime.getURL('/'));
    if (sender.id !== chrome.runtime.id || !extensionPage) {
      respond({ ok: false, error: '账号请求只能由扩展页面发起。' });
      return;
    }
    void handleAccountRequest(message as AccountRequestMessage)
      .then(respond, () => respond({ ok: false, error: '账号服务暂时无法连接。' }));
    return true;
  }

  if (typeof message === 'object' && message !== null && 'type' in message && message.type === 'OPEN_PRIVACY_PAGE') {
    const extensionPage = sender.url?.startsWith(chrome.runtime.getURL('/'));
    if (sender.id !== chrome.runtime.id || !(extensionPage || emagMarket)) {
      respond({ ok: false, error: '隐私说明请求来源无效。' });
      return;
    }
    const policyUrl = import.meta.env.VITE_PRIVACY_POLICY_URL?.trim()
      || chrome.runtime.getURL('privacy.html');
    // 目标来自构建配置，正式包会打开公开 HTTPS 政策，开发包保留本地说明回退。
    void chrome.tabs.create({ url: policyUrl })
      .then(() => respond({ ok: true }), () => respond({ ok: false, error: '无法打开隐私说明。' }));
    return true;
  }

  if (typeof message === 'object' && message !== null && 'type' in message
    && (message.type === 'REFINE_GPSR_NAME' || message.type === 'TRANSLATE_GPSR_NAME')) {
    const extensionPage = sender.url?.startsWith(chrome.runtime.getURL('/'));
    const productPage = emagMarket && sender.url?.startsWith('https://');
    if (sender.id !== chrome.runtime.id || !(extensionPage || productPage)) {
      respond({ ok: false, error: '品名服务请求来源无效。' });
      return;
    }
    void handleGpsrNameRequest(message).then(respond);
    return true;
  }

  if (isQueueMessage(message)) {
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith('https://')
      || !(productIdFromUrl(sender.url) || listingMarketFromUrl(sender.url))) {
      respond({ ok: false, error: '图搜任务只能从 eMAG 商品页、搜索页或类目列表页创建。' });
      return;
    }
    const job: ImageJob = { ...message, expiresAt: Date.now() + 90_000 };
    void chrome.storage.session.set({ [jobKey(message.jobId)]: job })
      .then(() => respond({ ok: true }), () => respond({ ok: false, error: '无法暂存图搜图片。' }));
    return true;
  }

  if (!message || typeof message !== 'object' || !('type' in message) || !('jobId' in message)) return;
  const request = message as { type: unknown; jobId: unknown };
  if (!validId(request.jobId) || host !== 'air.1688.com' || !sender.url?.includes('/kapp/1688-search/pc-image-search')) {
    respond({ ok: false, error: '图搜任务来源或编号无效。' });
    return;
  }

  const key = jobKey(request.jobId);
  if (request.type === 'TAKE_1688_IMAGE_SEARCH') {
    void chrome.storage.session.get(key).then(async (values) => {
      const job = values[key] as ImageJob | undefined;
      if (!job || job.expiresAt < Date.now()) {
        if (job) await chrome.storage.session.remove(key);
        respond({ ok: true, job: null });
        return;
      }
      respond({ ok: true, job });
    }, () => respond({ ok: false, error: '读取图搜任务失败。' }));
    return true;
  }

  if (request.type === 'ACK_1688_IMAGE_SEARCH') {
    void chrome.storage.session.remove(key).then(() => respond({ ok: true }), () => respond({ ok: false }));
    return true;
  }
});
