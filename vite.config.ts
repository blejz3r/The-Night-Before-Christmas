import { defineConfig } from 'vite';

// relative base: the static build works from any folder or domain
export default defineConfig({
  base: './',
  build: { target: 'es2020', assetsInlineLimit: 0 },
  server: { host: true },
});
