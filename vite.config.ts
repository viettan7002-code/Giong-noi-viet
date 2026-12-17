import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function readPackageVersion(): string {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8');
    const parsed = JSON.parse(raw) as { version?: unknown };
    if (typeof parsed.version === 'string' && parsed.version.trim()) {
      return parsed.version.trim();
    }
  } catch {
    // Fallback to default version
  }
  return '1.0.0';
}

export default defineConfig(() => {
  const rawVersion = process.env.VITE_APP_VERSION?.trim() || readPackageVersion();
  const appVersion = rawVersion.replace(/^[vV]+/, '').trim() || '1.0.0';
  const githubRepo = process.env.VITE_GITHUB_REPO?.trim() || 'viettan7002-code/App-m-i-';

  return {
    base: './',
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
      __GITHUB_REPO__: JSON.stringify(githubRepo),
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true as const,
      hmr: false,
      ws: false as const,
      watch: {
        ignored: ['**/android/**', '**/dist/**'],
      },
    },
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
  };
});
