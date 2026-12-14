import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

// Grammar Academy: `lesson.json?meta` yields only the lesson's `meta` block, so the
// catalog stays small and each full lesson is downloaded only when it is opened.
function grammarMeta(): Plugin {
  const SUFFIX = '?meta';
  return {
    name: 'grammar-meta',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!source.endsWith('.json' + SUFFIX)) return null;
      const resolved = await this.resolve(source.slice(0, -SUFFIX.length), importer, { skipSelf: true });
      return resolved ? '\0grammar-meta:' + resolved.id + '.meta.js' : null;
    },
    load(id) {
      if (!id.startsWith('\0grammar-meta:')) return null;
      const file = id.slice('\0grammar-meta:'.length, -'.meta.js'.length);
      this.addWatchFile(file);
      const { meta } = JSON.parse(readFileSync(file, 'utf8'));
      return `export default ${JSON.stringify(meta)};`;
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  // Served from the site root (Render static site); VITE_BASE overrides it for a sub-path host
  base: process.env.VITE_BASE || '/',
  plugins: [grammarMeta(), react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});
