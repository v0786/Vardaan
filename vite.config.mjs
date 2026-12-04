import { defineConfig } from 'vite';
import { dashboardApi } from './server/dashboard.mjs';

export default defineConfig({
  plugins: [{
    name: 'vardaan-dashboard-api',
    configureServer(server) {
      server.middlewares.use(dashboardApi);
    },
    configurePreviewServer(server) {
      server.middlewares.use(dashboardApi);
    },
  }],
});
