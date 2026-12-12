import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The Express server sends the Content-Security-Policy as a header. The static build (GitHub Pages or any
// file server) has no such header, so the same policy goes into the built page as a <meta>. Not in
// development: the React refresh preamble is an inline script and the policy would block it.
const staticCsp = {
  name: 'static-csp',
  apply: 'build',
  transformIndexHtml: () => [{
    tag: 'meta',
    injectTo: 'head-prepend',
    attrs: {
      'http-equiv': 'Content-Security-Policy',
      content: "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'",
    },
  }],
};

export default defineConfig({
  plugins: [react(), staticCsp],
  base: './', // relative asset paths: the build works from any folder (GitHub Pages, file server...)
  server: {
    port: 5180,
    proxy: { '/api': 'http://localhost:3010' }, // during development, API calls go to the Express server
    fs: { allow: ['..'] }, // the client imports ../shared (rules and service shared with the server)
  },
});
