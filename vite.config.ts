import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Single-file build: dist/index.html is fully self-contained, so it can be
// opened by double-clicking (file://) or dropped on any static host.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
});
