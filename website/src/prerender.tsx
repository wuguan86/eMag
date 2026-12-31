import { renderToReadableStream } from 'react-dom/server';
import { SitePage } from './SitePage';
import type { PublicPage } from './publicPages';

export async function renderPage(page: PublicPage) {
  // 等待按需加载的类目表和标签表单，避免静态页面只包含加载提示。
  const stream = await renderToReadableStream(<SitePage page={page}/>, { onError(error) { throw error; } });
  await stream.allReady;
  return new Response(stream).text();
}
