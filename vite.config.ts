import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Обычная сборка — для Telegram и сервера. --mode demo — один HTML-файл, где игра идёт в браузере против ботов.
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  return {
    root: 'client',
    plugins: [
      react(), tailwindcss(), ...(demo ? [viteSingleFile()] : []),
      { name: 'tg', transformIndexHtml: () => (demo ? [] : [{ tag: 'script', attrs: { src: 'https://telegram.org/js/telegram-web-app.js' }, injectTo: 'head-prepend' as const }]) },
    ],
    build: { outDir: demo ? '../dist-demo' : '../dist', emptyOutDir: true },
    server: { host: true, allowedHosts: true, proxy: { '/socket.io': { target: 'http://localhost:3000', ws: true } } },
  };
});
