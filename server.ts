import fs from 'node:fs';
import path from 'node:path';
import express, { type Request } from 'express';
import { createApiApp } from './server/createApiApp.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function getRequestOrigin(req: Request): string {
  const proto = req.header('x-forwarded-proto')?.split(',')[0]?.trim() || req.protocol || 'https';
  const host =
    req.header('x-forwarded-host')?.split(',')[0]?.trim() ||
    req.header('host') ||
    `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function injectAbsoluteMeta(html: string, req: Request): string {
  const origin = getRequestOrigin(req);
  const cleanPath = (req.path || '/').replace(/[<>"']/g, '');
  const fullUrl = `${origin}${cleanPath}`;
  const logoUrl = `${origin}/logo.png`;

  return html
    .replace(/(<meta\s+property="og:url"\s+content=")[^"]*(")/i, `$1${fullUrl}$2`)
    .replace(/(<meta\s+property="og:image"\s+content=")[^"]*(")/i, `$1${logoUrl}$2`)
    .replace(/(<meta\s+name="twitter:image"\s+content=")[^"]*(")/i, `$1${logoUrl}$2`)
    .replace(/"url":\s*"\/logo\.png"/g, `"url": "${logoUrl}"`)
    .replace(/"logo":\s*"\/logo\.png"/g, `"logo": "${logoUrl}"`)
    .replace(/"image":\s*"\/logo\.png"/g, `"image": "${logoUrl}"`);
}

async function startServer() {
  const app = createApiApp();

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexPath = path.resolve(distDir, 'index.html');
    const cachedIndexHtml = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, 'utf8') : null;

    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res) => {
      if (cachedIndexHtml) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(injectAbsoluteMeta(cachedIndexHtml, req));
        return;
      }
      res.sendFile(indexPath);
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`PicURL universal storage server listening on http://0.0.0.0:${PORT}`);
  });
  // Disable request timeout so very large streaming uploads never time out prematurely
  server.requestTimeout = 0;
}

startServer().catch((err) => {
  console.error('Failed to start PicURL server:', err);
  process.exit(1);
});
