import { createRoot, hydrateRoot } from 'react-dom/client';
import { SitePage } from './SitePage';
import { pageForPath } from './publicPages';
import './styles.css';
import './workspace.css';

const root = document.getElementById('root')!;
const content = <SitePage page={pageForPath(window.location.pathname)}/>;
if (root.firstElementChild) hydrateRoot(root, content);
else createRoot(root).render(content);
