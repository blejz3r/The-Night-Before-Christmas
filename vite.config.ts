import { defineConfig } from 'vite';

// SINGLE_FILE=1: everything in one script, for the single-file artifact (scripts/pack-artifact.mjs)
const singleFile = process.env.SINGLE_FILE === '1';

// relative base: the static build works from any folder or domain
export default defineConfig({
  base: './',
  build: {
    target: 'es2020', assetsInlineLimit: 0,
    rolldownOptions: singleFile ? { output: { codeSplitting: false } } : {},
  },
  server: { host: true },
});
