import { start } from './start.js';

const root = document.querySelector<HTMLElement>('[data-experts-app]');
if (!root) throw new Error('The page has no element with the attribute data-experts-app.');
await start(root);
