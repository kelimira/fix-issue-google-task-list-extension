import { expect, test } from '@playwright/test';
import { CONFIGURED, SHOTS, UNCONFIGURED, mockGoogle, newServer, stubChrome, t } from './harness';

const signedIn = { token: 'tok1' };
const shot = (page: import('@playwright/test').Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const showFilters = (page: import('@playwright/test').Page) => page.getByRole('button', { name: /Show filters/ }).click();

test('sign-in, list, check, add, show completed, sign out', async ({ page }) => {
  const s = newServer();
  s.delayMs = { post: 600 };
  await stubChrome(page);
  await mockGoogle(page, s);
  await page.goto(CONFIGURED);

  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled();
  await shot(page, 'signin');
  await page.getByRole('button', { name: 'Sign in with Google' }).click();

  await expect(page.getByText('Write quarterly report')).toBeVisible();
  await expect(page.getByText('Mar 5, 2026')).toBeVisible();
  await expect(page.getByText('Old thing')).toHaveCount(0);
  await expect(page.getByText('2 open')).toBeVisible();
  await shot(page, 'tasks-list');

  await page.getByRole('checkbox', { name: 'Book flights' }).click();
  await expect(page.getByText('Book flights')).toHaveCount(0);
  expect(s.tasks.L1.find((x) => x.id === '2')?.status).toBe('completed');

  const input = page.getByLabel('New task');
  await input.fill('Buy stamps');
  await input.press('Enter');
  const row = page.getByRole('checkbox', { name: 'Buy stamps' });
  await expect(row).toBeDisabled();
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await shot(page, 'tasks-pending-add');
  await expect(row).toBeEnabled();

  await showFilters(page);
  await page.getByLabel('Show completed').check();
  await expect(page.getByText('Old thing')).toBeVisible();
  await expect(page.getByText('Book flights')).toBeVisible();
  expect(s.requests.some((r) => r.url.includes('showCompleted=true') && r.url.includes('showHidden=true'))).toBe(true);
  await shot(page, 'tasks-completed-shown');
  await page.getByRole('checkbox', { name: 'Old thing' }).uncheck();
  expect(s.tasks.L1.find((x) => x.id === '3')?.status).toBe('needsAction');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  expect(s.revoked).toEqual(['token=tok-signed-in']);
});

test('reopening with a stored token skips sign-in and persists list choice', async ({ page }) => {
  const s = newServer();
  await stubChrome(page, { ...signedIn, prefs: { selectedListId: 'L2', showCompleted: false } });
  await mockGoogle(page, s);
  await page.goto(CONFIGURED);
  await expect(page.getByText('Milk')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Groceries' })).toBeVisible();
});

test('stale selected list falls back silently', async ({ page }) => {
  const s = newServer();
  await stubChrome(page, { ...signedIn, prefs: { selectedListId: 'deleted', showCompleted: false } });
  await mockGoogle(page, s);
  await page.goto(CONFIGURED);
  await expect(page.getByText('Write quarterly report')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('unconfigured client id shows setup message and no redirect', async ({ page }) => {
  await stubChrome(page);
  await page.goto(UNCONFIGURED);
  await expect(page.getByText(/OAuth client ID not configured/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeDisabled();
  await shot(page, 'signin-unconfigured');
});

test('empty list and loading skeleton', async ({ page }) => {
  const s = newServer();
  s.tasks.L1 = [];
  s.delayMs = { lists: 800 };
  await stubChrome(page, signedIn);
  await mockGoogle(page, s);
  await page.goto(CONFIGURED);
  await expect(page.getByLabel('Loading tasks')).toBeVisible();
  await shot(page, 'tasks-loading');
  await expect(page.getByText('No tasks here yet')).toBeVisible();
  await shot(page, 'tasks-empty');
});

test('zero lists shows the account empty state', async ({ page }) => {
  const s = newServer();
  s.lists = [];
  await stubChrome(page, signedIn);
  await mockGoogle(page, s);
  await page.goto(CONFIGURED);
  await expect(page.getByText('No task lists on this account')).toBeVisible();
});

test('hostile titles render as inert text', async ({ page }) => {
  const s = newServer();
  s.tasks.L1 = [t('1', '<img src=x onerror="window.__pwned=1"><b>bold</b>')];
  await stubChrome(page, signedIn);
  await mockGoogle(page, s);
  await page.goto(CONFIGURED);
  await expect(page.getByText('<img src=x onerror="window.__pwned=1"><b>bold</b>')).toBeVisible();
  expect(await page.locator('li img, li b').count()).toBe(0);
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  await shot(page, 'tasks-xss-title');
});

test('500 on lists shows an error with Retry, then recovers', async ({ page }) => {
  const s = newServer();
  let fail = true;
  s.override = () => (fail ? 500 : undefined);
  await stubChrome(page, signedIn);
  await mockGoogle(page, s);
  await page.goto(CONFIGURED);
  await expect(page.getByRole('alert')).toContainText('500');
  await shot(page, 'tasks-error');
  const before = s.requests.length;
  fail = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('Write quarterly report')).toBeVisible();
  expect(s.requests.length).toBeGreaterThan(before);
});

test('offline shows an Offline pill with Retry and does not loop', async ({ page }) => {
  const s = newServer();
  s.override = () => 'abort';
  await stubChrome(page, signedIn);
  await mockGoogle(page, s);
  await page.goto(CONFIGURED);
  await expect(page.getByText('Offline')).toBeVisible();
  await page.waitForTimeout(500);
  expect(s.requests.length).toBeLessThanOrEqual(2);
});

test('401 on toggle re-auths once silently and the change sticks', async ({ page }) => {
  const s = newServer();
  s.override = (method, _u, auth) => (method === 'PATCH' && auth === 'Bearer tok1' ? 401 : undefined);
  await stubChrome(page, { ...signedIn, nextToken: 'tok2' });
  await mockGoogle(page, s);
  await page.goto(CONFIGURED);
  await page.getByRole('checkbox', { name: 'Book flights' }).click();
  await expect(page.getByText('Book flights')).toHaveCount(0);
  await expect.poll(() => s.tasks.L1.find((x) => x.id === '2')?.status).toBe('completed');
  expect(s.requests.filter((r) => r.method === 'PATCH').map((r) => r.auth)).toEqual(['Bearer tok1', 'Bearer tok2']);
});

test('401 that cannot be refreshed returns to Sign-in', async ({ page }) => {
  const s = newServer();
  s.override = (method) => (method === 'PATCH' ? 401 : undefined);
  await stubChrome(page, { ...signedIn, nextToken: 'tok2' });
  await mockGoogle(page, s);
  await page.goto(CONFIGURED);
  await page.getByRole('checkbox', { name: 'Book flights' }).click();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await expect(page.getByText(/session expired/i)).toBeVisible();
});
