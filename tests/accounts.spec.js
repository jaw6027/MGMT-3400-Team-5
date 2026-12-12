import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const customerPassword = 'An independent customer password';
const appointmentDescription = 'Pin the hem on my green skirt';
const garment = 'Green linen skirt';
const customerPhone = '555-0107';
const garmentPhoto = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgMEoBAADMAJeFcI9tAAAAAElFTkSuQmCC';

async function readJson(response, status = 200) {
  expect(response.status(), await response.text()).toBe(status);
  return response.json();
}

async function session(context) {
  return readJson(await context.request.get('/api/session'));
}

async function privateGet(context, path) {
  const { token } = await session(context);
  return context.request.get(path, { headers: { 'x-cnd-csrf': token } });
}

const studio = async context => readJson(await privateGet(context, '/api/studio'));

async function post(context, origin, path, data) {
  const { token } = await session(context);
  const headers = { Origin: origin };
  if (token) headers['x-cnd-csrf'] = token;
  return context.request.post(path, { data, headers });
}

async function register(page, name, email) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create customer account', exact: true }).click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(customerPassword);
  const registration = page.waitForResponse(response => new URL(response.url()).pathname === '/api/register');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  expect((await registration).status()).toBe(201);
  await expect(page.getByRole('button', { name: 'Customer fitting', exact: true })).toBeVisible();
}

async function signOut(page) {
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Customer sign in', exact: true })).toBeVisible();
}

test('customer accounts persist their own fitting records and employees manage both customers', async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  const aliceContext = page.context();
  const otherContext = await browser.newContext({ baseURL });
  const otherPage = await otherContext.newPage();

  try {
    await register(page, 'Alice Alvarez', 'alice@account-test.example');
    const alice = (await session(aliceContext)).user;
    expect(alice).toMatchObject({ name: 'Alice Alvarez', role: 'customer' });
    const request = await readJson(await post(aliceContext, baseURL, '/api/requests', {
      request: { kind: 'catalog', garment, notes: 'Shorten the hem by two inches.' },
    }), 201);
    await readJson(await post(aliceContext, baseURL, '/api/fitting', {
      action: 'contact',
      data: { name: alice.name, email: alice.email, phone: customerPhone },
    }));
    const item = { id: randomUUID(), name: 'Alice’s private tee', category: 'top', activity: 'Everyday', image: garmentPhoto };
    const aliceWardrobe = await readJson(await post(aliceContext, baseURL, '/api/wardrobe/items', {
      operation: 'put',
      records: [item],
    }));
    expect(aliceWardrobe.items).toContainEqual(expect.objectContaining({ id: item.id, name: item.name }));

    await page.reload();
    await page.getByRole('button', { name: 'Customer fitting', exact: true }).click();
    await expect(page.locator('#fit-mode')).toHaveCount(0);
    await expect(page.locator('#fit-customer-select')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Service quotes', exact: true })).toBeHidden();
    await expect(page.getByRole('link', { name: 'Referrals', exact: true })).toBeHidden();
    await page.locator('#fit-description').fill(appointmentDescription);
    await page.getByRole('button', { name: 'Book appointment', exact: true }).click();
    await expect(page.locator('#fit-body')).toContainText(appointmentDescription);

    await page.getByRole('tab', { name: 'Measurements', exact: true }).click();
    await page.locator('#fit-measure-job').selectOption(`request:${request.requestId}`);
    await page.locator('#fit-m-waist').fill('29');
    await page.locator('#fit-m-hips').fill('39');
    await page.locator('#fit-measured-by').fill('Alice Alvarez');
    await page.locator('[name=permission][value=yes]').check();
    await page.getByRole('button', { name: 'Save measurements and permission', exact: true }).click();
    await expect(page.locator('#fit-body')).toContainText(/29 in/);

    const aliceStudio = await studio(aliceContext);
    expect(aliceStudio.state.customers.map(customer => customer.id)).toEqual([alice.id]);
    expect(aliceStudio.state.appointments).toHaveLength(1);
    expect(aliceStudio.state.measurements).toHaveLength(1);
    expect(aliceStudio.state.measurements[0]).toMatchObject({
      customerId: alice.id,
      permission: 'yes',
      valuesCm: { waist: 73.66, hips: 99.06 },
    });
    const appointment = aliceStudio.state.appointments[0];

    await register(otherPage, 'Bob Bennett', 'bob@account-test.example');
    const bob = (await session(otherContext)).user;
    const bobStudio = await studio(otherContext);
    expect(bob.id).not.toBe(alice.id);
    expect(bobStudio.state.customers.map(customer => customer.id)).toEqual([bob.id]);
    expect(bobStudio.state.appointments).toEqual([]);
    expect(bobStudio.state.measurements).toEqual([]);
    expect(bobStudio.requests).toEqual([]);
    expect(bobStudio.quotes).toEqual([]);
    expect(await readJson(await privateGet(otherContext, '/api/wardrobe'))).toEqual({ items: [], outfits: [] });
    expect(bobStudio.busy).toContainEqual({
      tailor: appointment.tailor,
      start: appointment.start,
      end: appointment.end,
    });
    expect(JSON.stringify(bobStudio)).not.toContain(appointmentDescription);
    expect(JSON.stringify(bobStudio)).not.toContain(customerPhone);

    const cancelRequest = { action: 'cancel-appointment', data: { id: appointment.id } };
    const forbidden = await post(otherContext, baseURL, '/api/fitting', {
      ...cancelRequest,
      customerId: alice.id,
    });
    expect(forbidden.status()).toBe(403);
    const missing = await post(otherContext, baseURL, '/api/fitting', cancelRequest);
    expect(missing.status()).toBe(400);
    const occupied = await post(otherContext, baseURL, '/api/fitting', {
      action: 'appointment',
      data: { type: 'initial', tailor: appointment.tailor, start: appointment.start, description: 'An overlapping fitting' },
    });
    expect(occupied.status()).toBe(409);
    expect((await studio(aliceContext)).state.appointments[0].status).toBe('booked');
    await otherPage.getByRole('button', { name: 'Customer fitting', exact: true }).click();
    await expect(otherPage.locator('#fit-body')).not.toContainText(appointmentDescription);

    await signOut(otherPage);
    await otherPage.getByLabel('Email', { exact: true }).fill('alice@account-test.example');
    await otherPage.getByLabel('Password', { exact: true }).fill(customerPassword);
    await otherPage.getByRole('button', { name: 'Sign in', exact: true }).click();
    await otherPage.getByRole('button', { name: 'Customer fitting', exact: true }).click();
    await expect(otherPage.locator('#fit-body')).toContainText(appointmentDescription);
    await otherPage.getByRole('tab', { name: 'Measurements', exact: true }).click();
    await expect(otherPage.locator('#fit-body')).toContainText(/29 in/);
    await expect(otherPage.locator('#fit-body')).toContainText(customerPhone);
    await expect(otherPage.locator('#fit-body')).not.toContainText('Bob Bennett');
    await otherPage.getByRole('button', { name: 'My wardrobe', exact: true }).first().click();
    await expect(otherPage.getByRole('heading', { name: item.name, exact: true })).toBeVisible();

    await signOut(otherPage);
    await otherPage.getByRole('button', { name: 'Employee sign in', exact: true }).click();
    await otherPage.getByLabel('Shared password', { exact: true }).fill(process.env.CND_ACCOUNT_TEST_PASSWORD);
    await otherPage.getByRole('button', { name: 'Sign in', exact: true }).click();
    const employeeNav = otherPage.getByRole('navigation', { name: 'Main navigation' });
    await expect(employeeNav.locator('[data-page="requests"]')).toBeHidden();
    await expect(employeeNav.locator('[data-page="wardrobe"]')).toBeHidden();
    await employeeNav.getByRole('button', { name: 'Design studio', exact: true }).click();
    await otherPage.getByRole('button', { name: 'Keep original', exact: true }).click();
    await expect(otherPage.locator('.after')).toHaveClass(/original/);
    await otherPage.getByRole('button', { name: 'Proposed look', exact: true }).click();
    await expect(otherPage.locator('.before')).toBeHidden();
    await expect(otherPage.locator('#request-fitting')).toBeHidden();
    await expect(otherPage.locator('#measurements-link')).toBeHidden();
    await expect(otherPage.locator('#notes')).toBeHidden();
    await expect(otherPage.getByRole('button', { name: /Open my wardrobe/ })).toBeHidden();
    await employeeNav.getByRole('button', { name: 'Services', exact: true }).click();
    await expect(otherPage.locator('.service-card')).toHaveCount(48);
    await otherPage.getByRole('button', { name: 'Reimagine a thrift find', exact: true }).click();
    await otherPage.getByLabel('Find a service or an idea').fill('scarf');
    await expect(otherPage.locator('.service-card')).toHaveCount(1);
    await expect(otherPage.locator('.service-card')).toContainText('Scarf-to-garment project');
    await expect(otherPage.locator('#catalog-unsure, [data-idea], #catalog-idea-dialog')).toHaveCount(0);

    const [referrals] = await Promise.all([
      otherPage.waitForEvent('popup'),
      employeeNav.getByRole('link', { name: 'Referrals', exact: true }).click(),
    ]);
    await expect(referrals).toHaveURL(url => url.pathname === '/referral-tracker/index.html');
    await expect(referrals.getByRole('heading', { name: 'Every connection starts somewhere.' })).toBeVisible();
    await referrals.close();
    await otherPage.getByRole('button', { name: 'Customer fitting', exact: true }).click();
    await expect(otherPage.locator('#fit-mode')).toHaveCount(0);
    const customers = otherPage.locator('#fit-customer-select');
    await customers.selectOption(alice.id);
    await expect(otherPage.locator('#fit-body')).toContainText(appointmentDescription);
    await customers.selectOption(bob.id);
    await expect(otherPage.locator('#fit-body')).not.toContainText(appointmentDescription);
    const employeeStudio = await studio(otherContext);
    expect(employeeStudio.state.customers.map(customer => customer.id)).toEqual(expect.arrayContaining([alice.id, bob.id]));
    expect(employeeStudio.state.measurements).toContainEqual(aliceStudio.state.measurements[0]);
    expect((await privateGet(otherContext, '/api/wardrobe')).status()).toBe(403);

    await otherPage.getByRole('button', { name: 'Service quotes', exact: true }).click();
    await otherPage.locator('#quote-tailor').fill('Studio employee');
    await otherPage.locator('#quote-approved').check();
    await otherPage.getByRole('button', { name: 'Confirm approved quote', exact: true }).click();
    await expect(otherPage.getByRole('button', { name: 'Open quote', exact: true })).toBeVisible();
    const [quote] = (await studio(otherContext)).quotes;
    const proposalStudio = await readJson(await post(otherContext, baseURL, '/api/fitting', {
      action: 'proposal',
      customerId: alice.id,
      data: { requestId: request.requestId, quoteId: quote.id, garment, changes: 'Shorten the hem.', accepted: true },
    }));
    const [proposal] = proposalStudio.state.proposals;
    const customerProposal = await studio(aliceContext);
    expect(customerProposal.quotes).toEqual([]);
    expect(customerProposal.state.proposals).toContainEqual(proposal);
    const orderStudio = await readJson(await post(aliceContext, baseURL, '/api/fitting', {
      action: 'agree',
      data: { id: proposal.id, agreed: true },
    }));
    const [order] = orderStudio.state.orders;
    const staffNote = 'Internal pin arrangement for Alice';
    const checked = await readJson(await post(otherContext, baseURL, '/api/fitting', {
      action: 'checklist',
      customerId: alice.id,
      data: {
        id: order.id,
        results: {
          'Agreed alteration finished': 'Passed',
          'Garment fit and movement': 'Passed',
          'Seams and finishing': 'Passed',
        },
        followUp: staffNote,
      },
    }));
    expect(checked.state.orders[0].followUp).toBe(staffNote);
    expect((await studio(aliceContext)).state.orders[0]).not.toHaveProperty('followUp');
  } finally {
    await otherContext.close();
  }
});

test('private requests require authenticated sessions and employee permissions', async ({ context, baseURL, playwright }) => {
  expect((await context.request.get('/api/studio')).status()).toBe(401);
  const wrongEmployeePassword = await post(context, baseURL, '/api/employee-login', {
    password: customerPassword,
  });
  expect(wrongEmployeePassword.status()).toBe(401);
  expect((await session(context)).user).toBeNull();

  const { user } = await readJson(await post(context, baseURL, '/api/register', {
    name: 'Charlie Chang',
    email: 'charlie@account-test.example',
    password: customerPassword,
  }), 201);
  expect(user.role).toBe('customer');
  const { token } = await session(context);
  const cookie = (await context.cookies()).find(cookie => cookie.name === 'cnd_session');
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict' });

  expect((await context.request.get('/api/studio')).status()).toBe(403);
  const wrongOrigin = await context.request.post('/api/logout', {
    data: {},
    headers: { Origin: 'https://account-test.example', 'x-cnd-csrf': token },
  });
  expect(wrongOrigin.status()).toBe(403);
  expect((await post(context, baseURL, '/api/quotes', { quote: {} })).status()).toBe(403);

  const loggedOut = await post(context, baseURL, '/api/logout', {});
  expect(loggedOut.ok()).toBe(true);
  expect((await session(context)).user).toBeNull();
  const staleSession = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { Cookie: `${cookie.name}=${cookie.value}`, 'x-cnd-csrf': token },
  });
  try {
    expect((await staleSession.get('/api/studio')).status()).toBe(401);
  } finally {
    await staleSession.dispose();
  }
});
