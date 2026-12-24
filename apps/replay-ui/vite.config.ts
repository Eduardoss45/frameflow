import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const currentDir = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(currentDir, '../..');

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@eduardoss45/frameflow-replay-engine': resolve(
        repoRoot,
        'packages/replay-engine/src/index.ts'
      ),
      '@eduardoss45/frameflow-agent': resolve(repoRoot, 'packages/agent/src/index.ts'),
    },
  },
  server: {
    fs: {
      allow: [repoRoot],
    },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
  },
});
