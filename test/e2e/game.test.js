import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { joinByLink, lookAtRole, openVillage, phaseOf, startWorld, takeTurn } from './harness.mjs';

let world;
before(async () => { world = await startWorld(); });
after(async () => { await world.close(); });

async function startGame(names) {
  const pages = [];
  for (const _ of names) pages.push(await world.openPhone());
  const code = await openVillage(pages[0], world.base, names[0]);
  for (let i = 1; i < names.length; i += 1) await joinByLink(pages[i], world.base, code, names[i]);
  await pages[0].waitForFunction((n) => document.querySelectorAll('.people li').length === n, names.length);
  await pages[0].click('[data-key="start"]');
  for (const page of pages) await page.waitForSelector('.window-button');
  return { pages, code };
}

test('five phones play until somebody wins, with reloads on the way', { timeout: 180_000 }, async () => {
  const { pages } = await startGame(['Miriam', '<b>Jakob</b>', 'Selma', 'Tobi', 'Leni']);
  const [host, guest] = pages;

  const roles = [];
  for (const page of pages) {
    assert.equal(await page.isDisabled('[data-key="ready"]'), true, 'nobody is ready before looking');
    roles.push(await lookAtRole(page));
    await page.click('[data-key="ready"]');
  }
  assert.equal(roles.filter((r) => r === 'Werwolf').length, 1);
  assert.equal(roles.filter((r) => r === 'Seherin').length, 1);
  await host.waitForSelector('.names');

  await guest.reload();
  await guest.waitForSelector('.names');
  await host.reload();
  await host.waitForSelector('.names');
  assert.equal(await phaseOf(host), 'night');

  for (let i = 0; i < 400 && (await phaseOf(host)) !== 'end'; i += 1) {
    for (const page of pages) await takeTurn(page);
    await host.waitForTimeout(100);
  }
  for (const page of pages) {
    await page.waitForSelector('.winner');
    const shown = await page.$$eval('.cast .note', (notes) => notes.map((n) => n.textContent.split(', ')[0]));
    assert.deepEqual(shown, roles, 'the end shows the roles everybody saw at the start');
    assert.ok((await page.textContent('.cast')).includes('<b>Jakob</b>'), 'names stay plain text');
  }

  await host.click('[data-key="again"]');
  await guest.waitForSelector('.qr');
  assert.deepEqual(world.errors, []);
});

test('joining by typing the code, and what happens when it does not work', { timeout: 90_000 }, async () => {
  const host = await world.openPhone();
  const code = await openVillage(host, world.base, 'Host');

  const guest = await world.openPhone({ locale: 'en-GB' });
  await guest.goto(world.base);
  await guest.click('[data-key="join"]');
  assert.equal(await guest.textContent('.notice'), 'Enter your name first.');
  await guest.fill('[data-key="name"]', 'Ann');
  await guest.fill('[data-key="code"]', 'AB');
  await guest.click('[data-key="join"]');
  assert.match(await guest.textContent('.notice'), /five characters/);
  await guest.fill('[data-key="code"]', code === 'ZZZZZ' ? 'YYYYY' : 'ZZZZZ');
  await guest.click('[data-key="join"]');
  await guest.waitForSelector('.notice');
  assert.match(await guest.textContent('.notice'), /does not exist/);

  await guest.click('.quiet');
  await guest.fill('[data-key="code"]', ` ${code.toLowerCase()} `);
  await guest.click('[data-key="join"]');
  await guest.waitForSelector('.people');
  assert.ok((await guest.textContent('.people')).includes('Ann'));

  await host.click('.people button');
  await guest.waitForSelector('.notice');
  assert.match(await guest.textContent('.notice'), /removed you/);
  assert.deepEqual(world.errors, []);
});

test('the QR code leads into the village', async () => {
  const host = await world.openPhone();
  const code = await openVillage(host, world.base, 'Host');
  const label = await host.getAttribute('.qr', 'aria-label');
  assert.ok(label.includes(code));
  // Chromium has no barcode reader on Linux, so the picture is compared with
  // the one the same library makes for the expected link.
  const { qrPath } = await import('../../js/qr.js');
  assert.equal(await host.getAttribute('.qr path', 'd'), qrPath(`${world.base}#${code}`).path);
});
