import { defineConfig } from 'vite';
// Keep hashed assets for already-open readers while a local rebuild publishes
// a new index. Removing them mid-build can force PDF.js to lose its Worker.
export default defineConfig({ root: 'web', build: { outDir: '../dist', emptyOutDir: false, rollupOptions: { output: { manualChunks: { pdf: ['pdfjs-dist'], math: ['katex'], react: ['react', 'react-dom'] } } } }, server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:8421' } } });
