import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import react from '@vitejs/plugin-react';
import { build, type Plugin, type ResolvedConfig } from 'vite';
import { publicPages, siteOrigin, type PublicPage } from '../src/publicPages.ts';

const rootPlaceholder = '<div id="root"></div>';

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

async function writePage(outputDirectory: string, page: PublicPage, content: string) {
  const file = path.join(outputDirectory, page.file);
  const template = await readFile(file, 'utf8');
  if (!template.includes(rootPlaceholder) || !content) throw new Error(`页面缺少预渲染根节点或正文：${page.path}`);
  const html = template.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(page.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/?\s*>/, () => `<meta name="description" content="${escapeHtml(page.description)}"/>`)
    .replace('</head>', `    <link rel="canonical" href="${siteOrigin}${page.path}"/>\n  </head>`)
    .replace('</head>', () => ('indexable' in page && page.indexable === false
      ? '    <meta name="robots" content="noindex,nofollow"/>\n  </head>' : '</head>'))
    .replace(rootPlaceholder, () => `<div id="root">${content}</div>`);
  await writeFile(file, html, 'utf8');
}

export function prerenderPublicPages(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'prerender-public-pages',
    apply: 'build',
    configResolved(resolved) { config = resolved; },
    async writeBundle({ dir }) {
      if (!dir) throw new Error('官网预渲染需要构建输出目录。');
      // 服务端入口与浏览器复用页面和配置，临时产物放在 node_modules 下以解析 React 等依赖。
      const renderDirectory = await mkdtemp(path.join(config.root, 'node_modules', '.prerender-'));
      try {
        await build({
          configFile: false,
          root: config.root,
          mode: config.mode,
          define: config.define,
          resolve: { dedupe: ['react', 'react-dom'] },
          plugins: [react()],
          publicDir: false,
          logLevel: 'warn',
          build: {
            ssr: 'src/prerender.tsx',
            outDir: renderDirectory,
            rollupOptions: { output: { entryFileNames: 'prerender.mjs' } },
          },
        });
        const { renderPage }: { renderPage: (page: PublicPage) => Promise<string> } = await import(pathToFileURL(path.join(renderDirectory, 'prerender.mjs')).href);
        await Promise.all(publicPages.map(async (page) => writePage(dir, page, await renderPage(page))));
      } finally {
        await rm(renderDirectory, { recursive: true, force: true });
      }

      const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n'
        + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + publicPages.filter((page) => !('indexable' in page) || page.indexable !== false)
          .map((page) => `  <url><loc>${siteOrigin}${page.path}</loc></url>\n`).join('') + '</urlset>\n';
      await Promise.all([
        writeFile(path.join(dir, 'sitemap.xml'), sitemap, 'utf8'),
        writeFile(path.join(dir, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${siteOrigin}/sitemap.xml\n`, 'utf8'),
      ]);
    },
  };
}
