import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// GitHub Pages serves a project repo from https://<user>.github.io/<repo>/,
// so every asset URL must start with /<repo>/. The deploy workflow sets
// BASE_PATH from the repository name; locally we serve from the root.
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  build: {
    // Firestore SDK is ~600 kB minified (185 kB gzipped); fine for this PoC.
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        sidepanel: resolve(import.meta.dirname, 'sidepanel.html'),
        mainstage: resolve(import.meta.dirname, 'mainstage.html'),
      },
    },
  },
});
