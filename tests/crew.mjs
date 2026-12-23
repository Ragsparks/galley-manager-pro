import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const base = process.env.CREW_TEST_URL || 'http://127.0.0.1:4430';
const browser = await chromium.launch({channel:'chrome'});
const pages = await Promise.all([375,320,390].map(width => browser.newPage({viewport:{width,height:812}})));
const [host,guest,extra] = pages;
const button = (p,name) => p.getByRole('button',{name,exact:true}).click();
const wait = (p,text) => p.getByText(text,{exact:true}).first().waitFor();
for (const page of pages) {
  page.setDefaultTimeout(15000);
  page.on('pageerror',e => console.error(e.message));
}
try {
  await host.goto(base);
  await button(host,'2 carts');
  await host.getByLabel('Chicken quantity').fill('82');
  await host.getByLabel('Cart 1 SPML').fill('4');
  await button(host,'CALCULATE DISTRIBUTION');
  await button(host,'Open Crew Room');
  await button(host,'Create room');
  await host.getByPlaceholder('e.g. L3').fill('Host');
  await button(host,'Create room');
  await wait(host,'Live');
  const code = await host.getByTestId('room-code').innerText();
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  if (base.startsWith('https://')) {
    await host.getByRole('img',{name:'Join room QR code'}).waitFor();
  } else {
    const popup = host.waitForEvent('popup');
    await host.getByText('Open guest tab').click();
    const preview = await popup;
    await preview.getByPlaceholder('6 characters').waitFor();
    assert.equal(await preview.getByPlaceholder('6 characters').inputValue(),code);
    await preview.close();
  }
  await guest.goto(base);
  await button(guest,'Crew Room');
  await button(guest,'Join room');
  await guest.getByPlaceholder('e.g. L3').fill('R3');
  await guest.getByPlaceholder('6 characters').fill(code.toLowerCase());
  await button(guest,'Join room');
  await wait(guest,'Live');
  await button(host,'Share meal plan');
  await wait(guest,'By hand · 6 Chicken');
  await wait(guest,'86');
  await button(host,'Calculate');
  await host.locator('.back-btn').first().click();
  await host.getByLabel('Chicken quantity').fill('83');
  await button(host,'CALCULATE DISTRIBUTION');
  await button(host,'Open Crew Room');
  await wait(guest,'86');
  host.once('dialog',d=>d.accept());
  await button(host,'Update shared plan');
  await wait(guest,'87');
  assert.equal(await guest.locator('.crew-plan article').count(),2);
  assert.equal(await guest.getByText('Update shared plan').count(),0);
  for (const p of [host,guest]) await button(p,'Chat');
  await guest.getByLabel('Message',{exact:true}).fill('Hello from R3');
  await button(guest,'Send');
  await wait(host,'Hello from R3');
  await host.getByLabel('Message',{exact:true}).fill('Ready');
  await button(host,'Send');
  await wait(guest,'Ready');
  for (const p of [host,guest]) assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await guest.reload();
  await button(guest,'Crew Room');
  await wait(guest,'Live');
  await wait(guest,'By hand · 7 Chicken');
  await guest.context().setOffline(true);
  await wait(guest,'Offline');
  await guest.context().setOffline(false);
  await wait(guest,'Live');
  await extra.addInitScript(()=>{window.WebSocket=class extends WebSocket {
    constructor(...args){ super(...args); this.close(); }
  }});
  await extra.goto(base+'/#room='+code);
  await extra.getByPlaceholder('e.g. L3').fill('R4');
  await button(extra,'Join room');
  await wait(extra,'Sync every 30s');
  await wait(extra,'By hand · 7 Chicken');
  extra.once('dialog',d=>d.accept());
  await button(extra,'Leave room');
  await wait(extra,'Create room');
  host.once('dialog',d=>d.accept());
  await button(host,'Close room');
  await guest.getByRole('alert').waitFor();
  await wait(guest,'Join room');
  console.log('PASS: multi-session plan, chat, reload, offline, fallback, leave and close');
} catch (e) {
  for(const p of pages) console.log((await p.locator('body').innerText()).slice(-440));
  throw e;
} finally { await browser.close(); }
