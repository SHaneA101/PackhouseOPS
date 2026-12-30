import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins:[react()],
  base:'./',
  build:{
    outDir:'../../assets/fruit-ai', emptyOutDir:true, cssCodeSplit:false,
    rollupOptions:{input:'src.jsx',output:{entryFileNames:'workspace.js',assetFileNames:'[name][extname]'}}
  }
});
