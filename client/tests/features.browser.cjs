const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { chromium } = require('playwright-core');

async function run() {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080', 'Run only with the isolated demo emulators');
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
  const accounts = execFileSync(process.execPath, ['scripts/seed-emulator.mjs'], { encoding: 'utf8' }).trim().split(/\r?\n/);
  const credentials = email => accounts.find(line => line.startsWith(email + ' ')).trim().split(/\s+/);
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--mode', 'emulator', '--host', '127.0.0.1', '--port', '5175', '--strictPort'], { stdio: 'ignore' });
  let browser;
  try {
    browser = await chromium.launch(process.env.SMART_GYM_BROWSER_EXECUTABLE
      ? { executablePath: process.env.SMART_GYM_BROWSER_EXECUTABLE }
      : { channel: 'chrome' });
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const nav = name => page.locator('.staff-nav').getByRole('button', { name, exact: true }).click();
    const subscriptionView = name => page.getByRole('navigation', { name: 'Subscription views' }).getByRole('button', { name, exact: true }).click();
    const wait = text => page.getByText(text, { exact: true }).waitFor();
    for (let attempt = 0; attempt < 12; attempt++) {
      try { await page.goto('http://127.0.0.1:5175'); break; }
      catch (error) { if (attempt === 11) throw error; await new Promise(done => setTimeout(done, 500)); }
    }
    const [email, password] = credentials('staff@example.test');
    await page.locator('input[type=email]').fill(email);
    await page.locator('input[type=password]').fill(password);
    await page.locator('button[type=submit]').click();
    await page.getByRole('button', { name: 'New walk-in', exact: true }).waitFor();
    for (const phone of ['012444111', '012444222']) {
      await nav('Check-in');
      await page.getByRole('button', { name: 'New customer', exact: true }).click();
      await page.getByLabel('Full name', { exact: true }).fill('Browser Shared Name');
      await page.getByLabel('Full name', { exact: true }).fill('   ');
      await page.getByRole('button', { name: 'Check in', exact: true }).click();
      await page.getByRole('alert').filter({ hasText: /name/ }).waitFor();
      await page.getByLabel('Full name', { exact: true }).fill('Browser Shared Name');
      await page.getByLabel('Phone (recommended for finding returning customers)').fill(phone);
      await page.getByRole('button', { name: 'Check in', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'checked in' }).waitFor();
    }
    await nav('Customers');
    assert.equal(await page.getByRole('button', { name: 'Check out Browser Shared Name', exact: true }).count(), 2);
    assert.equal(await page.getByRole('button', { name: 'Archive Browser Shared Name', exact: true }).count(), 0);
    await page.locator('.directory-list li').filter({ hasText: 'Phone ending 4111' })
      .getByRole('button', { name: 'Check out Browser Shared Name', exact: true }).click();
    await page.getByLabel('Payment method', { exact: true }).selectOption('cash');
    const paid = page.getByRole('button', { name: 'Confirm paid checkout' });
    assert.equal(await paid.isDisabled(), true);
    await page.getByLabel('I confirmed the correct customer for this checkout').check();
    await page.getByLabel('I received the payment', { exact: true }).check();
    await paid.click();
    await page.getByRole('status').filter({ hasText: 'Payment recorded' }).waitFor();
    await nav('Plans & Subscriptions');
    await page.getByRole('heading', { name: 'Members & coverage', exact: true }).waitFor();
    await subscriptionView('Plans');
    const create = async (name, months, price) => {
      await page.getByLabel('Name', { exact: true }).fill(name);
      await page.getByLabel('Duration in calendar months').fill(months);
      await page.getByLabel('Price (USD)').fill(price);
      await page.getByRole('button', { name: 'Create plan', exact: true }).click();
      await wait('Membership plan saved.');
    };
    await create('Browser Monthly', '1', '50');
    await create('Browser Yearly', '12', '550');
    await subscriptionView('Sell or renew');
    await page.getByLabel('Find customer by name, phone or reference').fill('012444111');
    await page.locator('.walk-in-customer-results button').filter({ hasText: 'Browser Shared Name' }).click();
    await page.getByLabel("I verified this customer's reference or contact details").check();
    const purchase = async label => {
      await page.getByLabel('Active plan').selectOption({ label });
      await page.getByLabel('Payment method', { exact: true }).selectOption('bank');
      await page.getByLabel(/I actually received/).check();
      await page.getByRole('button', { name: 'Confirm payment and activate or renew' }).click();
      await page.getByRole('status').filter({ hasText: 'Recorded:' }).waitFor();
    };
    await purchase('Browser Monthly — 1 month(s), $50.00');
    await page.getByLabel("I verified this customer's reference or contact details").check();
    await purchase('Browser Yearly — 12 month(s), $550.00');
    await subscriptionView('Members');
    await page.getByLabel('Find a member', { exact: true }).fill('012444111');
    await page.locator('.membership-members li').filter({ hasText: 'Browser Shared Name' }).waitFor();
    await page.locator('.membership-members li').getByText('Active membership', { exact: true }).waitFor();
    assert.equal(await page.locator('.membership-members li').count(), 1);
    for (const query of ['012 444 111', '012-444-111', '(012) 444111']) {
      await page.getByLabel('Find a member', { exact: true }).fill(query);
      await page.locator('.membership-members li').filter({ hasText: 'Browser Shared Name' }).waitFor();
      assert.equal(await page.locator('.membership-members li').count(), 1);
    }
    await page.getByLabel('Find a member', { exact: true }).fill('012444111');
    if (process.env.SMART_GYM_SCREENSHOT_DIR) {
      require('node:fs').mkdirSync(process.env.SMART_GYM_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: process.env.SMART_GYM_SCREENSHOT_DIR + '/members-desktop.png', fullPage: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: process.env.SMART_GYM_SCREENSHOT_DIR + '/members-mobile.png', fullPage: true });
      await page.setViewportSize({ width: 1280, height: 720 });
    }
    await page.getByLabel('Membership status', { exact: true }).selectOption('expired');
    await wait('No members match this view.');
    await page.getByLabel('Membership status', { exact: true }).selectOption('active');
    await page.locator('.membership-members li').getByRole('button', { name: 'Purchase or renew', exact: true }).click();
    await page.getByText('Membership:', { exact: false }).waitFor();
    assert.equal(await page.getByLabel("I verified this customer's reference or contact details").isChecked(), false);
    await subscriptionView('History');
    await page.getByRole('heading', { name: 'Purchase and renewal history', exact: true }).waitFor();
    await page.getByText('Browser Yearly', { exact: false }).first().waitFor();
    await nav('Check-in');
    await page.getByRole('button', { name: 'Returning customer', exact: true }).click();
    await page.getByLabel('Search by name, phone, ID, or customer reference').fill('012444111');
    await page.locator('.walk-in-customer-results button').filter({ hasText: 'Browser Shared Name' }).click();
    await page.getByText('active', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('Visit type').inputValue(), 'subscription');
    await page.getByLabel(/I confirmed this is the correct customer using/).check();
    await page.getByRole('button', { name: 'Check in', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'checked in' }).waitFor();
    await nav('Open Visits');
    const members = page.getByRole('region', { name: 'Open subscription visits' });
    await members.getByRole('button', { name: 'Check out', exact: true }).click();
    await members.getByLabel('I confirmed this is the correct customer', { exact: true }).check();
    await members.getByRole('button', { name: 'Check out without another charge' }).click();
    await members.getByRole('status').filter({ hasText: 'no extra payment' }).waitFor();
    await nav('Customers');
    await page.getByRole('button', { name: /All customers/ }).click();
    await page.getByRole('searchbox').fill('012444111');
    await page.getByRole('button', { name: /Edit details for Browser Shared Name/ }).click();
    await page.getByLabel('Full name', { exact: true }).fill('   ');
    await page.getByRole('button', { name: 'Save details', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: /name/i }).waitFor();
    await page.getByLabel('Full name', { exact: true }).fill('Browser Edited Member');
    await page.getByRole('button', { name: 'Save details', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Customer details saved' }).waitFor();
    await nav('Attendance History');
    await page.getByLabel('Customer name, ID or reference').fill('Browser Edited Member');
    assert.equal(await page.locator('.walk-in-records li').count(), 2);
    await page.getByText('Covered by subscription — $0 additional', { exact: true }).waitFor();
    await nav('Payments');
    await page.getByLabel('Customer ID, reference or name').fill('Browser Edited Member');
    await page.getByLabel('Payment purpose').selectOption('all');
    await wait('Total matching payments: $602.00');
    await page.getByLabel('Payment purpose').selectOption('renewal');
    await wait('Total matching payments: $550.00');
    await page.getByLabel('Customer ID, reference or name').fill('Nonexistent payment customer');
    await wait('No payments match the filters.');
    await page.getByLabel('From', { exact: true }).fill('2026-11-29');
    await page.getByLabel('Through', { exact: true }).fill('2020-01-01');
    await wait('Invalid date range.');
    await nav('Customers');
    await page.getByRole('button', { name: /All customers/ }).click();
    await page.getByRole('searchbox').fill('012444111');
    await page.getByRole('button', { name: 'Archive Browser Edited Member', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm archive', exact: true }).click();
    await wait('Browser Edited Member archived.');
    await wait('No customers match your search.');
    await nav('Plans & Subscriptions');
    await subscriptionView('Members');
    await page.getByLabel('Find a member', { exact: true }).fill('012444111');
    await wait('No members match this view.');
    await page.getByLabel('Find a member', { exact: true }).fill('');
    await page.getByLabel('Membership status', { exact: true }).selectOption('all');
    await page.getByText('Archived customer', { exact: true }).first().waitFor();
    await subscriptionView('Plans');
    await page.locator('.walk-in-records li').filter({ hasText: 'Browser Monthly' })
      .filter({ has: page.getByRole('button', { name: 'Edit plan', exact: true }) })
      .getByRole('button', { name: 'Edit plan', exact: true }).click();
    await page.getByLabel('Price (USD)').fill('60');
    await page.getByLabel('Available for new purchases').uncheck();
    await page.getByRole('button', { name: 'Save plan changes', exact: true }).click();
    await wait('Membership plan saved.');
    await page.locator('.walk-in-records li').filter({ hasText: 'Browser Monthly' })
      .filter({ hasText: 'Inactive (cannot sell)' }).first().waitFor();
    await page.reload();
    await nav('Dashboard');
    await page.getByText('Active Subscriptions', { exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    for (const feature of ['Customers', 'Plans & Subscriptions', 'Check-in', 'Open Visits', 'Payments', 'Attendance History']) {
      await nav(feature);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, feature + ' overflows on mobile');
      if (feature === 'Plans & Subscriptions') {
        for (const view of ['Members', 'Sell or renew', 'Plans', 'History']) {
          await subscriptionView(view);
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, view + ' overflows on mobile');
        }
      }
    }
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await page.locator('input[type=email]').waitFor();
    await page.reload();
    await page.locator('input[type=email]').waitFor();
    await page.locator('input[type=email]').fill(email);
    await page.locator('input[type=password]').fill('deliberately-incorrect-password');
    await page.locator('button[type=submit]').click();
    await wait('Invalid email or password.');
    console.log('Browser acceptance passed: duplicate names, walk-in payment, monthly purchase, yearly renewal, automatic covered check-in, zero-charge checkout, profile editing, combined attendance, payment-purpose filters and totals, refresh and mobile dashboard.');
    const denied = await browser.newPage();
    await denied.goto('http://127.0.0.1:5175');
    const [badEmail, badPassword] = credentials('unapproved@example.test');
    await denied.locator('input[type=email]').fill(badEmail);
    await denied.locator('input[type=password]').fill(badPassword);
    await denied.locator('button[type=submit]').click();
    await denied.getByRole('alert').filter({ hasText: 'access' }).waitFor();
    console.log('Unapproved browser account denied.');
    await denied.close();
    await page.locator('input[type=password]').fill(password);
    await page.getByLabel('Remember me', { exact: true }).check();
    await page.locator('button[type=submit]').click();
    await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
    const remembered = await context.newPage();
    await remembered.goto('http://127.0.0.1:5175');
    await remembered.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await page.locator('input[type=email]').waitFor();
    await remembered.bringToFront();
    await remembered.locator('input[type=email]').waitFor();
    console.log('Remember-me persists into a second tab; logout clears the shared session.');
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
