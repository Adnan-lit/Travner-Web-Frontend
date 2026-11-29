// Writes public/assets/config.json at build time. Vercel rewrites cannot proxy
// WebSockets, so chat connects straight to the backend. On Vercel builds this
// defaults to the Render service; set BACKEND_WS_URL to override it (e.g. for
// a preview backend). Local builds keep the committed same-origin defaults.
import { writeFileSync } from 'node:fs';

const DEFAULT_VERCEL_WS_URL = 'https://travner-web-backend.onrender.com/ws';

/** Accept a bare backend origin too: the STOMP endpoint always lives at /ws. */
function withWsPath(value) {
  const url = new URL(value);
  if (url.pathname === '' || url.pathname === '/') {
    url.pathname = '/ws';
  }
  return url.toString();
}

const configured = process.env.BACKEND_WS_URL?.trim() || (process.env.VERCEL ? DEFAULT_VERCEL_WS_URL : '');
const wsUrl = configured ? withWsPath(configured) : '';
if (wsUrl) {
  const config = { apiBaseUrl: '', wsUrl };
  writeFileSync(new URL('../public/assets/config.json', import.meta.url), JSON.stringify(config, null, 2) + '\n');
  console.log(`runtime config: wsUrl=${wsUrl}`);
}
