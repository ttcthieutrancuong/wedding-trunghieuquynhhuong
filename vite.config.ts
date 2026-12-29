import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

function excludeOriginalPhotoSources() {
  return {
    name: 'exclude-original-photo-sources',
    apply: 'build' as const,
    async closeBundle() {
      await Promise.all(
        ['img-primary', 'img-secondary'].map(folder =>
          rm(path.join(projectRoot, 'dist/assets', folder), { recursive: true, force: true }),
        ),
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), excludeOriginalPhotoSources()],
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});
