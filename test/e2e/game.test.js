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

test('the host runs the game instead of playing', { timeout: 120_000 }, async () => {
  const names = ['Jakob', 'Selma', 'Tobi', 'Leni', 'Emre'];
  const host = await world.openPhone();
  const code = await openVillage(host, world.base, 'Miriam');
  await host.check('[data-key="narrator"]');
  const phones = {};
  for (const name of names) {
    phones[name] = await world.openPhone();
    await joinByLink(phones[name], world.base, code, name);
  }
  assert.ok((await phones.Jakob.textContent('#content')).includes('Miriam leitet das Spiel'));

  const openPerson = async (name) => {
    await host.click(`.person:has(.name:text-is("${name}"))`);
    await host.waitForSelector('#dialog[open]');
  };
  await openPerson('Selma');
  await host.click('.role-choice button:has-text("Werwolf")');
  await openPerson('Tobi');
  await host.click('.role-choice button:has-text("Seherin")');
  await host.click('[data-key="start"]');
  for (const name of names) await phones[name].waitForSelector('.window-button');
  assert.equal(await lookAtRole(phones.Selma), 'Werwolf');
  assert.equal(await lookAtRole(phones.Tobi), 'Seherin');

  await host.click('[data-key="next"]');
  await phones.Selma.click('.names button:has-text("Jakob")');
  await phones.Selma.click('[data-key="confirm"]');
  await host.waitForSelector('.doing:text-is("jagt Jakob")');
  await host.reload();
  await host.waitForSelector('.doing:text-is("jagt Jakob")');
  await host.click('[data-key="next"]');

  // The rules suggest Jakob. The narrator wants Leni to die instead.
  const dies = (name) => host.locator(`li:has(.name:text-is("${name}")) .switch`);
  assert.equal(await dies('Jakob').isChecked(), true);
  await dies('Jakob').uncheck();
  await dies('Leni').check();
  await host.click('[data-key="decide"]');
  await phones.Emre.waitForSelector('.death');
  assert.match(await phones.Emre.textContent('.death'), /^Leni ist gestorben\./);

  await openPerson('Emre');
  await host.click('[data-key="alive"]');
  await phones.Emre.waitForSelector('h2:text-is("Du bist tot")');
  await openPerson('Emre');
  await host.click('[data-key="alive"]');
  await phones.Emre.waitForSelector('[data-key="ready"]');

  await host.click('#menu-button');
  await host.click('summary');
  const wins = host.locator('details button', { hasText: 'Das Dorf gewinnt' });
  await wins.click();
  await host.locator('details button', { hasText: 'Sicher?' }).click();
  await phones.Jakob.waitForSelector('.winner:text-is("Das Dorf gewinnt")');
  await host.click('[data-key="again"]');
  await host.waitForSelector('.qr');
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

test('a narrator without phones keeps a sheet and uses it again', async () => {
  const page = await world.openPhone();
  await page.goto(world.base);
  await page.click('[data-key="sheets"]');
  await page.fill('[data-key="new-sheet"]', 'Freitagsrunde');
  await page.click('[data-key="new-sheet-ok"]');
  await page.fill('[data-key="new-names"]', 'Graf Zahn, <b>Lotte</b>, Rabenmutter');
  await page.press('[data-key="new-names"]', 'Enter');
  const row = (name) => page.locator(`.sheet li:has(.name:text-is("${name}"))`);
  const press = (name, label) => row(name).locator('.marks button', { hasText: label }).click();
  assert.equal(await page.locator('.sheet li').count(), 3);
  assert.equal(await page.inputValue('[data-key="new-names"]'), '');

  await row('Graf Zahn').locator('.person').click();
  await page.click('.role-choice button:has-text("Werwolf")');
  await row('Rabenmutter').locator('.person').click();
  await page.fill('[data-key="own-role"]', 'Kräuterfrau');
  await page.click('[data-key="own-role-ok"]');
  await row('Rabenmutter').locator('.person').click();
  await page.click('[data-key="mayor"]');
  assert.match(await row('Graf Zahn').textContent(), /Werwolf/);
  assert.match(await row('Rabenmutter').textContent(), /Kräuterfrau.*Bürgermeister/);

  await press('<b>Lotte</b>', 'Werwolf tötet');
  assert.match(await row('<b>Lotte</b>').textContent(), /vom Werwolf getötet \(Tag 1\)/);
  await press('<b>Lotte</b>', 'Hexe heilt');
  await page.click('[data-key="next-day"]');
  await press('Rabenmutter', 'Hexe tötet');
  await press('Graf Zahn', 'Dorf verurteilt');
  await press('Graf Zahn', 'Rückgängig');

  await page.reload();
  await page.waitForSelector('.sheet');
  assert.equal(await page.textContent('#phase'), 'Tag 2');
  assert.equal(await page.textContent('.progress'), '2 von 3 leben');
  assert.deepEqual(await page.locator('.record > *').allTextContents(), [
    'Tag 1', '<b>Lotte</b>: vom Werwolf getötet', '<b>Lotte</b>: von der Hexe geheilt',
    'Tag 2', 'Rabenmutter: von der Hexe getötet',
  ]);

  await page.click('#menu-button');
  await page.click('.danger:has-text("denselben Rollen")');
  await page.click('.danger:has-text("Sicher?")');
  assert.equal(await page.textContent('#phase'), 'Tag 1');
  assert.equal(await page.textContent('.progress'), '3 von 3 leben');
  assert.equal(await page.locator('.record').count(), 0);
  assert.match(await row('Rabenmutter').textContent(), /Kräuterfrau/);

  await page.click('[data-key="back"]');
  assert.match(await page.textContent('.people'), /Freitagsrunde3 Figuren, Tag 1/);
  assert.deepEqual(world.errors, []);
});
