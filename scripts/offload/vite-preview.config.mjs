// Serves a built frontend and proxies /api to the backend, so the browser sees one origin as it does
// behind the nginx image. Used only by scripts/offload/capture-on-node.sh.
//
// Env: CAPTURE_FRONTEND_ROOT (the packages/frontend folder holding the dist to serve),
//      CAPTURE_WEB_PORT, CAPTURE_API_PORT.
import { defineConfig } from 'vite';

const required = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
};

export default defineConfig({
  root: required('CAPTURE_FRONTEND_ROOT'),
  preview: {
    host: '127.0.0.1',
    port: Number(required('CAPTURE_WEB_PORT')),
    strictPort: true,
    proxy: {
      '/api': { target: `http://127.0.0.1:${required('CAPTURE_API_PORT')}`, changeOrigin: false },
    },
  },
});
