import path from 'node:path';
import express from 'express';
import { createApiApp } from './server/createApiApp.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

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
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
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
