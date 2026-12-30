import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import lettersHandler from './api/letters.js';

function localLettersApi() {
  return {
    name: 'local-private-letters-api',
    configureServer(server) {
      server.middlewares.use('/api/letters', (request, response, next) => {
        Promise.resolve(lettersHandler(request, response)).catch(next);
      });
    },
  };
}

export default defineConfig(() => ({
  plugins: [react(), localLettersApi()],
}));
