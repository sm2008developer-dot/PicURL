import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));

function resolveBuildSiteOrigin(): string {
  const raw =
    process.env.PUBLIC_SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '') ||
    process.env.URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '') ||
    process.env.APP_URL ||
    '';
  return raw.trim().replace(/\/+$/, '');
}

export default defineConfig(() => {
  const buildSiteOrigin = resolveBuildSiteOrigin();

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'inject-absolute-social-meta',
        transformIndexHtml(html) {
          if (!buildSiteOrigin || !/^https?:\/\//i.test(buildSiteOrigin)) {
            return html;
          }
          const logoUrl = `${buildSiteOrigin}/logo.png`;
          return html
            .replace(/(<meta\s+property="og:url"\s+content=")[^"]*(")/i, `$1${buildSiteOrigin}/$2`)
            .replace(/(<meta\s+property="og:image"\s+content=")[^"]*(")/i, `$1${logoUrl}$2`)
            .replace(/(<meta\s+name="twitter:image"\s+content=")[^"]*(")/i, `$1${logoUrl}$2`)
            .replace(/"url":\s*"\/logo\.png"/g, `"url": "${logoUrl}"`)
            .replace(/"logo":\s*"\/logo\.png"/g, `"logo": "${logoUrl}"`)
            .replace(/"image":\s*"\/logo\.png"/g, `"image": "${logoUrl}"`);
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(ROOT_DIR, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
