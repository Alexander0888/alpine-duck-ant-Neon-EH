import { defineConfig } from 'vite';

export default defineConfig(({ command, isPreview }) => {
  const basePath =
    process.env.VITE_BASE_PATH ??
    (command === 'build' || isPreview ? '/alpine-duck-ant-Neon-EH/' : '/');

  return {
    base: basePath,
    build: {
      target: 'es2022',
      sourcemap: false,
      assetsInlineLimit: 0,
      rollupOptions: {
        output: {
          manualChunks: {
            three: ['three'],
          },
        },
      },
    },
    server: {
      port: 5173,
      strictPort: false,
    },
    preview: {
      port: 4173,
      strictPort: false,
    },
  };
});
