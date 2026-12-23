import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

// base './' 让构建产物可部署在 GitHub Pages 子路径；emptyOutDir:false 是因为
// scripts/build.py 先把 data.json / photos/ 写进 dist，vite 再补 index 与 assets。
export default defineConfig({
  base: './',
  plugins: [tailwindcss()],
  build: { outDir: 'dist', emptyOutDir: false },
});
