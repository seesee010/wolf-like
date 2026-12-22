// Opens real browsers that play against each other. The page is served
// locally and a local PeerJS broker replaces the public one, so the tests need
// no internet connection. Everything else is the real thing, WebRTC included.

import { once } from 'node:events';
import { PeerServer } from 'peer';
import { chromium } from 'playwright';
import { serve } from '../serve.mjs';

const freePort = async () => {
  const server = await serve(0);
  const { port } = server.address();
  server.close();
  await once(server, 'close');
  return port;
};

export async function startWorld() {
  const web = await serve(0);
  const base = `http://127.0.0.1:${web.address().port}/`;
  const brokerPort = await freePort();
  const broker = await new Promise((resolve) => {
    PeerServer({ host: '127.0.0.1', port: brokerPort, path: '/' }, resolve);
  });
  // Without a network, browsers cannot resolve each other's masked addresses.
  const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const errors = [];

  const openPhone = async ({ locale = 'de-AT', viewport = { width: 390, height: 844 }, ...rest } = {}) => {
    const context = await browser.newContext({ locale, viewport, ...rest });
    await context.route('**/js/config.js', (route) => route.fulfill({
      contentType: 'text/javascript',
      body: `export const ROOM_PREFIX = 'test-';
        export const BROKER = { host: '127.0.0.1', port: ${brokerPort}, path: '/', secure: false, config: { iceServers: [] } };`,
    }));
    context.on('request', (request) => {
      const { hostname } = new URL(request.url());
      if (hostname !== '127.0.0.1') errors.push(`request to ${request.url()}`);
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (error) => errors.push(error.stack));
    return page;
  };

  const close = async () => {
    await browser.close();
    for (const server of [broker, web]) {
      server.close();
      server.closeAllConnections();
    }
  };
  return { base, openPhone, errors, close };
}

export async function openVillage(page, base, name) {
  await page.goto(base);
  await page.fill('[data-key="name"]', name);
  await page.click('[data-key="open"]');
  await page.waitForSelector('.code');
  return (await page.textContent('.code')).trim();
}

export async function joinByLink(page, base, code, name) {
  await page.goto(`${base}#${code}`);
  await page.fill('[data-key="name"]', name);
  await page.click('[data-key="join"]');
  await page.waitForSelector('.people');
}

export const phaseOf = (page) => page.evaluate(() => document.documentElement.dataset.place);

/** Holds the window open and returns what it says. */
export async function lookAtRole(page) {
  await page.hover('.window-button');
  await page.mouse.down();
  const role = await page.textContent('.inside h2');
  await page.mouse.up();
  return role;
}

/** Taps whatever this page wants to be tapped. Returns false if there is nothing. */
export async function takeTurn(page) {
  return page.evaluate(() => {
    const confirm = () => document.querySelector('#actions .primary');
    if (!confirm()) return false;
    // One name is enough for everybody but Cupid. Voters could abstain, but
    // then nobody would ever die.
    for (let taps = 0; taps < 2; taps += 1) {
      const names = [...document.querySelectorAll('.names button')];
      const chosen = names.filter((n) => n.getAttribute('aria-pressed') === 'true');
      if (names.length === 0 || (chosen.length > 0 && !confirm().disabled)) break;
      names.find((n) => !chosen.includes(n))?.click();
    }
    if (confirm().disabled) return false;
    confirm().click();
    return true;
  });
}
