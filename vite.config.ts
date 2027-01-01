import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react-swc';
import { defineConfig, type Plugin } from 'vite';

/** DATA=some/file.json npm run dev shows that file instead of public/data/predictions.json. Development only. */
const otherData = (file: string | undefined): Plugin => ({
  name: 'other-data',
  apply: 'serve',
  transformIndexHtml: (html) => (file ? html.replace('</body>', '<b style="position:fixed;left:0;bottom:0;z-index:99;background:#ffe600;color:#000;padding:6px 12px;font:700 14px sans-serif">PLACEHOLDER NUMBERS</b></body>') : html),
  configureServer(server) {
    if (!file) return;
    server.middlewares.use('/data/predictions.json', (_req, res) => { res.setHeader('Content-Type', 'application/json'); res.end(fs.readFileSync(file)); });
  },
});

export default defineConfig({
  server: { host: '::', port: 8080 },
  plugins: [react(), otherData(process.env.DATA)],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
});
