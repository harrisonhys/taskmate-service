import { afterEach, expect, test } from 'bun:test';
import { startHarness, type Harness } from './helpers.ts';

let harness: Harness | undefined;
afterEach(() => { harness?.close(); harness = undefined; });

test('web app serves its assets, configured Google client and restrictive login policy', async () => {
  harness = await startHarness({ config: { googleWebClientId: 'mobile-test-client', googleBrowserClientId: 'web-test-client' } });
  const origin = new URL(harness.baseUrl).origin;
  const page = await fetch(origin);
  expect(page.status).toBe(200);
  expect(await page.text()).toContain('/web/app.js');
  expect(page.headers.get('content-security-policy')).toContain('https://accounts.google.com/gsi/client');
  expect(page.headers.get('cross-origin-opener-policy')).toBe('same-origin-allow-popups');
  const config = await fetch(`${origin}/web/config`);
  expect(await config.json()).toEqual({ google_client_id: 'web-test-client' });
  for (const asset of ['/web/style.css', '/web/app.js']) {
    const response = await fetch(`${origin}${asset}`);
    expect(response.status).toBe(200);
    expect((await response.text()).length).toBeGreaterThan(100);
  }
});
