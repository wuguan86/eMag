import { App } from './App';
import { PrivacyPage } from './PrivacyPage';
import { ToolPage } from './ToolPage';
import { resolveInstallLink } from './installLink';
import type { PublicPage } from './publicPages';
import { siteConfig } from './siteConfig';

const installUrl = resolveInstallLink(siteConfig.chromeStoreUrl)
  ?? 'https://chromewebstore.google.com/detail/fmmgoccclamilkekkclfbfkladoejdgm';

export function SitePage({ page }: { page: PublicPage }) {
  switch (page.id) {
    case 'home': return <App/>;
    case 'privacy': return <PrivacyPage/>;
    default: return <ToolPage type={page.id} installUrl={installUrl}/>;
  }
}
