import { defineConfig } from '@playwright/test';

const serve = (id: string, outDir: string, port: number) => ({
  command: `VITE_GOOGLE_CLIENT_ID=${id} npx vite build --outDir ${outDir} && npx vite preview --outDir ${outDir} --port ${port} --strictPort`,
  url: `http://localhost:${port}/popup.html`,
  reuseExistingServer: false,
  timeout: 120_000,
});

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  reporter: 'list',
  use: { viewport: { width: 360, height: 500 }, browserName: 'chromium' },
  webServer: [
    serve('e2e-client.apps.googleusercontent.com', 'dist-e2e', 4173),
    serve('YOUR_CLIENT_ID.apps.googleusercontent.com', 'dist-e2e-unconfigured', 4174),
  ],
});
