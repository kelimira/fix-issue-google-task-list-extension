export const PLACEHOLDER_CLIENT_ID = 'YOUR_CLIENT_ID.apps.googleusercontent.com';
export const CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
export const SCOPE = 'https://www.googleapis.com/auth/tasks';
export const API_BASE = 'https://tasks.googleapis.com/tasks/v1';
export const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

export function isConfigured(id: string = CLIENT_ID): boolean {
  return id !== '' && id !== PLACEHOLDER_CLIENT_ID && /^[\w-]+\.apps\.googleusercontent\.com$/.test(id);
}
