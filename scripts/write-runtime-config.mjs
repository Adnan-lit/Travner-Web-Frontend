// Writes public/assets/config.json from deploy-time environment variables.
// Vercel rewrites cannot proxy WebSockets, so chat must connect straight to
// the backend: set BACKEND_WS_URL (e.g. https://travner-api.onrender.com/ws)
// in the Vercel project. Without it the committed same-origin defaults stay.
import { writeFileSync } from 'node:fs';

const wsUrl = process.env.BACKEND_WS_URL?.trim();
if (wsUrl) {
  const config = { apiBaseUrl: '', wsUrl };
  writeFileSync(new URL('../public/assets/config.json', import.meta.url), JSON.stringify(config, null, 2) + '\n');
  console.log(`runtime config: wsUrl=${wsUrl}`);
}
