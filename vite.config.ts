import { defineConfig } from 'vite';

// Relative base so the same build works on any web path and inside a desktop wrapper.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1600 },
});
