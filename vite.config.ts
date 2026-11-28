import { defineConfig } from 'vite';

// base: './' makes all asset links relative, so the same build works on
// GitHub Pages (https://<user>.github.io/first-game/) and inside a mobile app wrapper.
export default defineConfig({
  base: './',
  build: { target: 'es2020' },
  test: { environment: 'node' },
} as any);
