import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const { POS_PORT = '3001' } = loadEnv(mode, process.cwd(), 'POS_');
  const proxy = { '/api/pos': `http://127.0.0.1:${POS_PORT}` };
  return { server: { proxy }, preview: { proxy } };
});
