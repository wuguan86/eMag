import { renderToString } from 'react-dom/server';
import { SitePage } from './SitePage';
import type { PublicPage } from './publicPages';

export function renderPage(page: PublicPage) {
  return renderToString(<SitePage page={page}/>);
}
