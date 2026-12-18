import { downloadBlob, fetchJpegImage } from './imageDownload';
import { blobToBase64, buildImageSearchUrl } from './imageSearchProtocol';

export async function start1688ImageSearch(imageUrl: string, productId: string | null): Promise<void> {
  const jobId = crypto.randomUUID();
  // 必须在点击事件内同步打开标签页，图片转换完成后再交给现有队列。
  const tab = window.open(buildImageSearchUrl(jobId), '_blank');
  if (!tab) throw new Error('浏览器阻止了新标签页，请允许此站点打开弹出窗口后重试。');
  tab.opener = null;
  const safeId = productId && /^[a-z\d_-]+$/i.test(productId) ? productId : jobId;
  const fileName = 'emag-' + safeId + '.jpg';
  let jpeg: Blob | null = null;
  try {
    jpeg = await fetchJpegImage(imageUrl);
    const imageBase64 = await blobToBase64(jpeg);
    const response = await chrome.runtime.sendMessage({ type: 'QUEUE_1688_IMAGE_SEARCH', jobId, fileName, imageBase64 });
    if (!response?.ok) throw new Error(response?.error ?? '扩展无法将图片交给 1688 页面。');
  } catch (error) {
    if (jpeg) downloadBlob(jpeg, fileName);
    const message = error instanceof Error ? error.message : 'JPEG图片准备失败，请重试。';
    throw new Error(message + (jpeg ? ' 已下载 JPEG，可在 1688 手动上传。' : ''), { cause: error });
  }
}
