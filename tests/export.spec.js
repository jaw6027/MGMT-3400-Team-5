import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const html = new URL('../exports/CraftNDetail-demo.html', import.meta.url);
const fulfilledUrl = 'http://127.0.0.1:5173/offline-export';
const customerNames = [
  'Avery Threadwell', 'Rowan Stitchley', 'Mira Cottonbrook', 'Ellis Seamford', 'Nina Hemsworth',
  'Luca Linenvale', 'Sloane Thimbleton', 'Tessa Bobbinwood', 'Theo Weftley', 'Ivy Spooler',
];
const sampleGarments = ['Charcoal work trousers', 'Navy linen blazer', 'Emerald midi dress', 'Mustard canvas jacket', 'Plum wrap skirt'];
const customerEmail = number => `customer${number}@example.com`;
const fitBody = page => page.locator('#fit-body');
const nav = (page, section) => page.locator(`nav [data-page="${section}"]`);
const signInButton = page => page.getByRole('button', { name: 'Sign in', exact: true });
const loginHeading = page => page.getByRole('heading', { name: 'Customer sign in', exact: true });
const fittingTab = (page, name) => page.getByRole('tab', { name, exact: true });

async function openOffline(page) {
  const context = page.context();
  const network = [];
  const errors = [];
  page.on('request', request => {
    const url = request.url();
    if (url !== html.href && url !== fulfilledUrl && !/^(data|blob|about):/.test(url)) network.push(url);
  });
  page.on('pageerror', error => errors.push(error.message));
  await context.setOffline(true);
  try {
    await page.goto(html.href);
  } catch (error) {
    // Managed Chromium explicitly blocks local URLs. Exercise the identical file without
    // networking through Playwright in that environment; other file errors still fail.
    if (!error.message.includes('ERR_BLOCKED_BY_ADMINISTRATOR')) throw error;
    test.info().annotations.push({ type: 'browser policy', description: 'file: navigation blocked; HTML fulfilled without networking' });
    await context.route(fulfilledUrl, route => route.fulfill({ path: fileURLToPath(html), contentType: 'text/html' }));
    await page.goto(fulfilledUrl);
  }
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await expect(loginHeading(page)).toBeVisible();
  return { network, errors };
}

async function signInCustomer(page, number, password = `customer@${number}`) {
  await page.getByLabel('Email', { exact: true }).fill(customerEmail(number));
  await page.getByLabel('Password', { exact: true }).fill(password);
  await signInButton(page).click();
}

async function signOut(page) {
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(loginHeading(page)).toBeVisible();
}

async function openWardrobe(page) {
  await nav(page, 'wardrobe').click();
  await expect(page.locator('#add-garment')).toBeEnabled();
}

async function expectEmptyFitting(page) {
  await nav(page, 'fitting').click();
  await expect(fitBody(page)).toContainText('No appointments yet');
  await fittingTab(page, 'Measurements').click();
  await expect(fitBody(page)).toContainText('No consented measurements saved yet.');
  await fittingTab(page, 'Orders and fit checks').click();
  await expect(fitBody(page)).toContainText('No proposals awaiting agreement.');
  await expect(fitBody(page)).toContainText('No approved alteration orders yet.');
  await expect(page.locator('#fit-question-link option')).toHaveCount(1);
}

test.beforeAll(() => {
  execFileSync(process.execPath, ['scripts/export-demo.mjs']);
});

test('offline customer sign-in isolates each of the ten profiles and seed records', async ({ page }) => {
  test.setTimeout(100_000);
  const { network, errors } = await openOffline(page);
  await expect(page.locator('script[src], link[rel=stylesheet]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Create customer account', exact: true })).toBeHidden();
  await signInCustomer(page, 1, 'customer@2');
  await expect(page.locator('#account-error')).toContainText(/incorrect/i);
  await expect(page.locator('main')).toBeHidden();

  for (const [index, name] of customerNames.entries()) {
    await test.step(`Sign in as customer ${index + 1} and inspect their own data`, async () => {
      await signInCustomer(page, index + 1);
      await expect(page.locator('#open-profile')).toContainText(name);
      await expect(nav(page, 'quotes')).toBeHidden();
      await expect(nav(page, 'referrals')).toBeHidden();
      await expect(page.locator('#fit-customer-select')).toBeHidden();
      await nav(page, 'requests').click();
      const requests = page.locator('#requests-list');
      const garment = sampleGarments[index];
      if (garment) {
        await expect(requests).toContainText(garment);
        for (const unrelated of sampleGarments.filter(value => value !== garment)) {
          await expect(requests).not.toContainText(unrelated);
        }
        await nav(page, 'fitting').click();
        if (index === 1) {
          await expect(fitBody(page).locator('.fit-record').filter({ hasText: garment })).toContainText('booked');
          await expect(fitBody(page)).toContainText('Can we keep the brass cuff buttons?');
        }
        await fittingTab(page, 'Measurements').click();
        await expect(fitBody(page).getByRole('heading', { name: /^(Request|Order) · / })).not.toHaveCount(0);
        await fittingTab(page, 'Orders and fit checks').click();
        if (index === 0 || index === 2 || index === 3) {
          const status = ['on going', '', 'ready for check up', 'complete'][index];
          const order = page.locator('[data-order-id]').filter({ hasText: garment });
          await expect(order.locator('.fit-tag').first()).toHaveText(status);
          if (index === 3) await expect(order.locator('.fit-tag').nth(1)).toHaveText('Picked up');
        }
        if (index === 4) {
          await expect(page.getByRole('button', { name: 'Agree and create alteration order' })).toBeVisible();
        }
        await openWardrobe(page);
        await expect(page.locator('.wardrobe-item')).not.toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Open outfit', exact: true })).not.toHaveCount(0);
      } else {
        await expect(requests).toContainText('No service requests yet.');
        await expectEmptyFitting(page);
        await openWardrobe(page);
        await expect(page.locator('.wardrobe-item')).toHaveCount(0);
        await expect(page.locator('#saved-outfits')).toContainText('Your saved outfits will appear here.');
      }
      await signOut(page);
    });
  }
  expect(errors).toEqual([]);
  expect(network).toEqual([]);
});

test('a new customer and staff share fitting changes across browser restarts', async ({ playwright }, testInfo) => {
  test.setTimeout(90_000);
  const profileDirectory = mkdtempSync(join(tmpdir(), 'craftndetail-offline-profile-'));
  const requestNote = 'Please preserve the original stitching.';
  const appointment = 'Check the green sample lining at the first fitting';
  const garment = 'Classroom sample skirt';
  const outfit = 'Classroom practice outfit';
  const staffPhone = '661-555-0194';
  const quoteName = 'Offline classroom hem';
  const launch = () => playwright.chromium.launchPersistentContext(profileDirectory, testInfo.project.use.launchOptions);
  let context = await launch();
  try {
    let page = context.pages()[0];
    let telemetry = await openOffline(page);
    await signInCustomer(page, 6);
    await expect(page.locator('#open-profile')).toContainText(customerNames[5]);
    await page.locator('#notes').fill(requestNote);
    await page.getByRole('button', { name: 'Review fitting request' }).click();
    await page.locator('#confirm-request').click();
    await page.getByRole('button', { name: 'Schedule a fitting for this request', exact: true }).click();
    await expect(page.locator('#fit-job')).toHaveValue(/^request:/);
    await page.locator('#fit-description').fill(appointment);
    await page.getByRole('button', { name: 'Book appointment', exact: true }).click();
    await expect(fitBody(page).locator('.fit-record')).toContainText(appointment);
    await openWardrobe(page);
    await page.locator('#add-garment').click();
    await page.locator('#garment-files').setInputFiles('public/images/skirt-comparison.png');
    await page.locator('#garment-name').fill(garment);
    await page.locator('#garment-category').selectOption('bottom');
    await page.getByRole('button', { name: 'Add to my wardrobe' }).click();
    await page.getByRole('button', { name: 'Add to outfit', exact: true }).click();
    await page.locator('#outfit-name').fill(outfit);
    await page.locator('#save-outfit').click();
    await expect(page.locator('#saved-outfits')).toContainText(outfit);
    await signOut(page);

    await page.getByRole('button', { name: 'Employee sign in', exact: true }).click();
    await expect(page.getByLabel('Email', { exact: true })).toBeHidden();
    await page.getByLabel('Shared password', { exact: true }).fill('customer@6');
    await signInButton(page).click();
    await expect(page.locator('#account-error')).toContainText(/incorrect/i);
    await page.getByLabel('Shared password', { exact: true }).fill('staffmgmt3400');
    await signInButton(page).click();
    const customers = page.locator('#fit-customer-select');
    await expect(customers).toBeVisible();
    await expect(nav(page, 'requests')).toBeHidden();
    await expect(nav(page, 'wardrobe')).toBeHidden();
    await nav(page, 'design').click();
    await page.getByRole('button', { name: 'Keep original', exact: true }).click();
    await expect(page.locator('.after')).toHaveClass(/original/);
    await page.getByRole('button', { name: 'Proposed look', exact: true }).click();
    await expect(page.locator('.before')).toBeHidden();
    await expect(page.locator('#request-fitting')).toBeHidden();
    await expect(page.locator('#measurements-link')).toBeHidden();
    await expect(page.locator('#notes')).toBeHidden();
    await expect(page.getByRole('button', { name: /Open my wardrobe/ })).toBeHidden();
    await nav(page, 'catalog').click();
    await expect(page.locator('.service-card')).toHaveCount(48);
    await page.getByRole('button', { name: 'Reimagine a thrift find', exact: true }).click();
    await page.getByLabel('Find a service or an idea').fill('scarf');
    await expect(page.locator('.service-card')).toHaveCount(1);
    await expect(page.locator('.service-card')).toContainText('Scarf-to-garment project');
    await expect(page.locator('#catalog-unsure, [data-idea], #catalog-idea-dialog')).toHaveCount(0);
    await nav(page, 'fitting').click();
    await expect(customers.locator('option').filter({ hasText: /@example\.com/ })).toHaveCount(10);
    for (const [index, name] of customerNames.entries()) {
      await customers.selectOption({ label: `${name} · ${customerEmail(index + 1)}` });
      await expect(fitBody(page).getByRole('heading', { name: `${name}’s appointments`, exact: true })).toBeVisible();
      if (index === 5) await expect(fitBody(page)).toContainText(appointment);
      else await expect(fitBody(page)).not.toContainText(appointment);
    }
    await customers.selectOption('demo-customer-6');
    await page.getByRole('button', { name: 'Cancel appointment only', exact: true }).click();
    await expect(fitBody(page).locator('.fit-record')).toContainText('canceled');
    await page.getByRole('button', { name: 'Edit customer contact details', exact: true }).click();
    await page.getByLabel('Phone number', { exact: true }).fill(staffPhone);
    await page.getByRole('button', { name: 'Save contact details', exact: true }).click();
    await expect(page.locator('#profile-dialog')).toBeHidden();
    await fittingTab(page, 'Measurements').click();
    await expect(fitBody(page)).toContainText(staffPhone);
    await page.locator('#fit-measure-job').selectOption({ label: 'Request · Skirt alteration' });
    await page.locator('#fit-m-waist').fill('28');
    await page.locator('#fit-m-hips').fill('39');
    await page.locator('#fit-measured-by').fill('Demo studio tailor');
    await page.locator('#fit-checked').check();
    await page.locator('[name=permission][value=yes]').check();
    await page.getByRole('button', { name: 'Save measurements and permission', exact: true }).click();
    await expect(fitBody(page)).toContainText('28 in');

    await nav(page, 'quotes').click();
    await page.locator('#quote-service').fill(quoteName);
    await page.locator('#quote-tailor').fill('Demo studio tailor');
    await page.locator('#quote-approved').check();
    await page.getByRole('button', { name: 'Confirm approved quote', exact: true }).click();
    await expect(page.locator('#quote-list')).toContainText(quoteName);
    await page.getByRole('button', { name: 'Referrals', exact: true }).click();
    const tracker = page.frameLocator('iframe[title="Retailer referral tracker"]');
    await expect(tracker.getByRole('heading', { name: 'Every connection starts somewhere.' })).toBeVisible();
    await tracker.getByRole('link', { name: 'Customer referrals', exact: true }).click();
    await expect(tracker.getByRole('button', { name: 'Export CSV', exact: true })).toBeVisible();
    await nav(page, 'fitting').click();
    await fittingTab(page, 'Orders and fit checks').click();
    await page.locator('.fit-request-details summary').click();
    await expect(page.locator('.fit-request-details')).toContainText(requestNote);
    await page.locator('#fit-proposal-request').selectOption({ label: 'Skirt alteration' });
    const quote = page.locator('#fit-proposal-quote');
    const quoteId = await quote.locator('option').filter({ hasText: quoteName }).getAttribute('value');
    await quote.selectOption(quoteId);
    await page.locator('#fit-proposal-form [name=accepted]').check();
    await page.getByRole('button', { name: 'Save studio proposal', exact: true }).click();
    await expect(fitBody(page)).toContainText('Waiting for the customer');
    await expect(page.getByRole('button', { name: 'Agree and create alteration order' })).toBeHidden();
    await signOut(page);
    expect(telemetry.errors).toEqual([]);
    expect(telemetry.network).toEqual([]);

    await context.close();
    context = await launch();
    page = context.pages()[0];
    telemetry = await openOffline(page);
    await signInCustomer(page, 7);
    await expect(page.locator('#open-profile')).toContainText(customerNames[6]);
    await nav(page, 'requests').click();
    await expect(page.locator('#requests-list')).toContainText('No service requests yet.');
    await expectEmptyFitting(page);
    await expect(fitBody(page)).not.toContainText(quoteName);
    await openWardrobe(page);
    await expect(page.locator('#wardrobe-grid')).not.toContainText(garment);
    await expect(page.locator('#saved-outfits')).not.toContainText(outfit);
    await signOut(page);

    await signInCustomer(page, 6);
    await nav(page, 'requests').click();
    await expect(page.locator('#requests-list')).toContainText(requestNote);
    await nav(page, 'fitting').click();
    await expect(fitBody(page).locator('.fit-record')).toContainText(appointment);
    await expect(fitBody(page).locator('.fit-record')).toContainText('canceled');
    await fittingTab(page, 'Measurements').click();
    await expect(fitBody(page)).toContainText(staffPhone);
    await expect(fitBody(page)).toContainText('28 in');
    await fittingTab(page, 'Orders and fit checks').click();
    await expect(fitBody(page)).toContainText(quoteName);
    await page.locator('[name=agreed]').check();
    await page.getByRole('button', { name: 'Agree and create alteration order', exact: true }).click();
    await expect(page.locator('[data-order-id]')).toContainText('on going');
    await openWardrobe(page);
    await expect(page.locator('#wardrobe-grid')).toContainText(garment);
    await expect(page.locator('#saved-outfits')).toContainText(outfit);
    await page.getByRole('button', { name: 'Open outfit', exact: true }).click();
    await expect(page.locator('#outfit-slots')).toContainText(garment);
    expect(telemetry.errors).toEqual([]);
    expect(telemetry.network).toEqual([]);
  } finally {
    await context.close();
    rmSync(profileDirectory, { recursive: true, force: true });
  }
});

test('the single file renders bundled demo features and preserves edits to seeded wardrobe records', async ({ page }) => {
  const { network, errors } = await openOffline(page);
  await signInCustomer(page, 1);
  await expect(page.locator('.before img')).toHaveJSProperty('naturalWidth', 1536);
  await page.getByRole('button', { name: 'Keep original', exact: true }).click();
  await expect(page.locator('.after')).toHaveClass(/original/);
  await nav(page, 'catalog').click();
  await expect(page.locator('.service-card')).toHaveCount(48);
  await nav(page, 'fitting').click();
  await fittingTab(page, 'Measurements').click();
  await page.locator('#fit-guide summary').click();
  await expect(page.locator('#fit-guide svg')).toHaveCount(6);
  await openWardrobe(page);
  await expect(page.locator('.wardrobe-item')).toHaveCount(4);
  const seedOutfit = page.locator('.outfit-card').filter({ hasText: 'Studio Monday' });
  await seedOutfit.getByRole('button', { name: 'Open outfit', exact: true }).click();
  await expect(page.locator('#styled-look img')).toBeVisible();
  await expect.poll(() => page.locator('#styled-look img').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await seedOutfit.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(seedOutfit).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove Studio work shirt', exact: true }).click();
  await expect(page.locator('.wardrobe-item')).toHaveCount(3);
  await signOut(page);
  await page.reload();
  await signInCustomer(page, 1);
  await openWardrobe(page);
  await expect(page.locator('.wardrobe-item')).toHaveCount(3);
  await expect(seedOutfit).toHaveCount(0);
  expect(errors).toEqual([]);
  expect(network).toEqual([]);
});
