import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: './',
  root: path.resolve(__dirname, 'src/entrypoints/newtab'),
  publicDir: path.resolve(__dirname, 'public'),
  resolve: {
    alias: {
      $lib: path.resolve(__dirname, 'src/lib'),
    },
  },
  plugins: [
    svelte(),
    {
      name: 'relative-public-assets',
      transformIndexHtml(html: string) {
        return html.replace(
          /(href|src)="\/(favicon\.svg|theme-init\.js)"/g,
          '$1="./$2"'
        );
      },
    },
  ],
  build: {
    outDir: path.resolve(__dirname, 'dist-web'),
    emptyOutDir: true,
    target: 'esnext',
    cssMinify: true,
  },
});
