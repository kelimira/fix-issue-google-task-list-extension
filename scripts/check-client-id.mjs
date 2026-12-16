import { loadEnv } from 'vite';

const PLACEHOLDER = 'YOUR_CLIENT_ID.apps.googleusercontent.com';
const id = loadEnv('production', process.cwd(), 'VITE_').VITE_GOOGLE_CLIENT_ID ?? '';

if (!id || id === PLACEHOLDER || !/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) {
  console.error('VITE_GOOGLE_CLIENT_ID is empty, a placeholder, or malformed. Set it in .env.local (see README).');
  process.exit(1);
}
