import { test, expect } from '@playwright/test';

async function openCalculator(page) {
  await page.goto('/');
  await page.getByRole('button', {name:'Service quotes',exact:true}).click();
}
async function enter(page, values) {
  for (const [key,value] of Object.entries(values)) await page.locator(`#quote-${key}`).fill(String(value));
}

test('cost and margin pricing use labor, materials, overhead and fitting', async ({page}) => {
  await openCalculator(page);
  // $40 cost / .70, rounded up to a customer price of $57.15.
  await expect(page.locator('#result-cost')).toHaveText('$40.00');
  await expect(page.locator('#result-suggested')).toHaveText('$57.15');
  await expect(page.locator('#result-profit')).toHaveText('$17.15');
  await enter(page,{materials:10,hours:2,rate:20,overhead:10,fitting:30,margin:20});
  await expect(page.locator('#result-cost')).toHaveText('$70.00');
  await expect(page.locator('#result-suggested')).toHaveText('$87.50');
  await expect(page.locator('#result-profit')).toHaveText('$17.50');
  await expect(page.locator('#result-margin')).toHaveText('20.00%');
  await enter(page,{materials:0,hours:0,rate:0,overhead:0,fitting:0,margin:0,price:0});
  await expect(page.locator('#result-cost')).toHaveText('$0.00');
  await expect(page.locator('#result-suggested')).toHaveText('$0.00');
  await expect(page.locator('#result-fixed-margin')).toHaveText('Undefined (zero price)');
  await enter(page,{materials:100,margin:99.99});
  await expect(page.locator('#result-suggested')).toHaveText('$1,000,000.00');
});

test('fixed quote remains fixed as fitting consumes profit and creates a loss', async ({page}) => {
  await openCalculator(page);
  await expect(page.locator('#result-before')).toHaveText('$20.00');
  await enter(page,{fitting:30});
  await expect(page.locator('#result-fixed')).toHaveText('$60.00');
  await expect(page.locator('#result-fitting')).toHaveText('$12.50');
  await expect(page.locator('#result-fixed-profit')).toHaveText('$7.50');
  await expect(page.locator('#result-fixed-margin')).toHaveText('12.50%');
  await enter(page,{fitting:60});
  await expect(page.locator('#result-fixed-profit')).toHaveText('-$5.00');
  await expect(page.locator('#quote-loss')).toContainText('loss');
  await page.getByRole('button',{name:'Use suggested price as fixed quote'}).click();
  await expect(page.locator('#quote-price')).toHaveValue('92.86');
  await expect(page.locator('#result-fixed-profit')).toHaveText('$27.86');
});

test('invalid inputs hide estimates and cannot be saved', async ({page}) => {
  await openCalculator(page);
  for (const [key,value] of [['materials','-1'],['hours','-1'],['rate','-1'],['overhead','-1'],['fitting','-1'],['margin','100'],['margin','-1'],['price','-1'],['hours',''],['fitting','0.5']]) {
    const field=page.locator(`#quote-${key}`), previous=await field.inputValue();
    await field.fill(value);
    await expect(page.locator('#result-cost')).toHaveText('—');
    await expect(page.locator('#confirm-quote')).toBeDisabled();
    await page.getByRole('button',{name:'Save draft quote',exact:true}).click();
    await expect(page.locator('#quote-list article')).toHaveCount(0);
    await field.fill(previous);
  }
  await page.locator('#quote-service').fill('   ');
  await page.getByRole('button',{name:'Save draft quote',exact:true}).click();
  await expect(page.locator('#quote-list article')).toHaveCount(0);
});

test('drafts persist, approval is required, and edits require fresh approval', async ({page}) => {
  await openCalculator(page);
  await page.locator('#quote-service').fill('Repair jacket lining');
  await enter(page,{materials:12,fitting:15});
  await page.getByRole('button',{name:'Save draft quote',exact:true}).click();
  await expect(page.locator('#quote-list')).toContainText('Draft · awaiting approval');
  await page.reload();
  await page.getByRole('button',{name:'Service quotes',exact:true}).click();
  await page.getByRole('button',{name:'Open quote',exact:true}).click();
  await expect(page.locator('#quote-service')).toHaveValue('Repair jacket lining');
  await expect(page.locator('#quote-materials')).toHaveValue('12');
  await expect(page.locator('#confirm-quote')).toBeDisabled();
  await page.locator('#quote-approved').check();
  await expect(page.locator('#confirm-quote')).toBeDisabled();
  await page.locator('#quote-tailor').fill('Taylor Demo');
  await page.getByRole('button',{name:'Confirm approved quote',exact:true}).click();
  await expect(page.locator('#quote-list')).toContainText('Approved by Taylor Demo');
  await enter(page,{fitting:30});
  await expect(page.locator('#quote-approved')).not.toBeChecked();
  await expect(page.locator('#confirm-quote')).toBeDisabled();
  await page.getByRole('button',{name:'Save draft quote',exact:true}).click();
  await expect(page.locator('#quote-list article')).toHaveCount(1);
  await expect(page.locator('#quote-list')).not.toContainText('Approved by');
  await page.getByRole('button',{name:'Delete quote',exact:true}).click();
  await expect(page.locator('#quote-list article')).toHaveCount(0);
});

test('calculator and existing navigation fit phone and desktop screens', async ({page}) => {
  await openCalculator(page);
  for (const width of [390,768,1024,1440]) {
    await page.setViewportSize({width,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    await expect(page.locator('#quote-form')).toBeVisible();
  }
  await page.getByRole('button',{name:'Design studio',exact:true}).click();
  await expect(page.locator('#quotes-page')).toBeHidden();
  await expect(page.locator('#design-page')).toBeVisible();
});

async function addMaterial(page, kind, record) {
  await page.locator(`#add-${kind}-material`).click();
  const row = page.locator(`#${kind}-material-records .quote-material`).last();
  for (const [key, value] of Object.entries(record)) {
    const field = row.locator(`[data-material="${key}"]`);
    if (key === 'basis') await field.selectOption(value);
    else await field.fill(String(value));
  }
  return row;
}

async function confirmQuote(page) {
  await page.locator('#quote-tailor').fill('Test tailor');
  await page.locator('#quote-approved').check();
  await page.locator('#confirm-quote').click();
}

const readQuotes = page => page.evaluate(() => JSON.parse(localStorage.getItem('cnd-service-quotes')));

test('estimates sum editable material records and require documentary fields for sourced prices', async ({page}) => {
  await openCalculator(page);
  await expect(page.locator('#quote-evidence')).toContainText('hypothetical');
  const zipper = await addMaterial(page, 'quote', {
    name: 'Test zipper', supplier: 'Test supplier', price: 12, packageQuantity: 6, unit: 'pieces', used: 2, basis: 'source',
  });
  await expect(zipper.locator('[data-material-cost]')).toHaveText('$2.00 per pieces · Material cost $4.00');
  await page.getByRole('button', {name:'Save draft quote', exact:true}).click();
  await expect(page.locator('#quote-list article')).toHaveCount(0);
  await zipper.getByLabel('Source reference').fill('Automated test fixture');
  await expect(page.locator('#confirm-quote')).toBeDisabled();
  await zipper.getByLabel('Recorded date').fill('2026-01-02');
  await addMaterial(page, 'quote', {
    name: 'Test thread', price: 9, packageQuantity: 3, unit: 'spools', used: 1,
  });
  await expect(page.locator('#quote-materials')).toBeDisabled();
  await expect(page.locator('#result-cost')).toHaveText('$42.00');
  await expect(page.locator('#estimated-materials')).toHaveText('$7.00');
  await expect(page.locator('#quote-evidence')).toContainText('hypothetical');
  await page.getByRole('button', {name:'Save draft quote', exact:true}).click();

  await page.reload();
  await page.getByRole('button', {name:'Service quotes', exact:true}).click();
  await page.getByRole('button', {name:'Open quote', exact:true}).click();
  await expect(page.locator('#quote-material-records .quote-material')).toHaveCount(2);
  await expect(page.getByLabel('Source reference').first()).toHaveValue('Automated test fixture');
  await page.getByLabel('Quantity used').first().fill('3');
  await expect(page.locator('#result-cost')).toHaveText('$44.00');
  await page.getByRole('button', {name:'Remove material', exact:true}).last().click();
  await expect(page.locator('#result-cost')).toHaveText('$41.00');
  await expect(page.locator('#quote-evidence')).toHaveText(/Labor and fitting times/);
});

test('saved actuals keep the customer price and tailor approval and flag unverified costs', async ({page}) => {
  await openCalculator(page);
  await enter(page, {materials:7, fitting:12});
  await confirmQuote(page);
  const [confirmed] = await readQuotes(page);
  await expect(page.locator('#comparison-price')).toHaveText('$60.00');
  await expect(page.locator('#estimated-total')).toHaveText('$47.00');
  await expect(page.locator('#actual-profit')).toHaveText('Pending');

  const actualMaterial = await addMaterial(page, 'actual', {
    name: 'Test zipper', supplier: 'Test supplier', price: 12, packageQuantity: 6, unit: 'pieces', used: 3,
  });
  await page.locator('#actual-labor-minutes').fill('90');
  await page.locator('#actual-fitting-minutes').fill('30');
  await page.locator('#actual-rate').fill('20');
  await page.locator('#actual-overhead-input').fill('12');
  const saveActual = page.getByRole('button', {name:'Save actual job records'});
  await saveActual.click();
  await expect(page.locator('#actual-error')).toContainText('observation date');
  await expect(page.locator('#quote-observed-average')).toHaveText('No saved time observations for this service.');
  await page.locator('#actual-observed-on').fill('2026-01-02');
  await saveActual.click();
  await expect(page.locator('#actual-materials')).toHaveText('Pending');
  await expect(page.locator('#actual-labor')).toHaveText('$30.00');
  await expect(page.locator('#actual-fitting')).toHaveText('$10.00');
  await expect(page.locator('#actual-evidence')).toContainText('every price has a source and date');

  await actualMaterial.getByLabel('Price basis').selectOption('source');
  await actualMaterial.getByLabel('Source reference').fill('Automated test fixture');
  await actualMaterial.getByLabel('Recorded date').fill('2026-01-02');
  await saveActual.click();
  await expect(page.locator('#actual-materials')).toHaveText('$6.00');
  await expect(page.locator('#actual-overhead')).toHaveText('$12.00');
  await expect(page.locator('#actual-total')).toHaveText('$58.00');
  await expect(page.locator('#actual-variance')).toHaveText('$11.00');
  await expect(page.locator('#actual-profit')).toHaveText('$2.00');
  await expect(page.locator('#actual-margin')).toHaveText('3.33%');
  await expect(page.locator('#quote-price')).toHaveValue('60');
  const [withActual] = await readQuotes(page);
  const {actual, ...quote} = withActual;
  expect(quote).toEqual(confirmed);
  expect(actual.observation).toMatchObject({labor:5400, fitting:1800, methods:{labor:'manual', fitting:'manual'}});

  await page.reload();
  await page.getByRole('button', {name:'Service quotes', exact:true}).click();
  await page.getByRole('button', {name:'Open quote', exact:true}).click();
  await enter(page, {price:75});
  await expect(page.locator('#comparison-price')).toHaveText('$60.00');
  await expect(page.locator('#actual-profit')).toHaveText('$2.00');
  await expect(page.locator('#confirm-quote')).toBeDisabled();
});

test('timer excludes overlapping fitting and saved observations supply service-specific averages', async ({page}) => {
  await page.clock.install();
  await openCalculator(page);
  const saveDraft = page.getByRole('button', {name:'Save draft quote', exact:true});
  const saveActual = page.getByRole('button', {name:'Save actual job records'});
  await saveDraft.click();
  await page.getByRole('button', {name:'Start labor timer', exact:true}).click();
  await expect(page.getByRole('button', {name:'Start fitting timer', exact:true})).toBeDisabled();
  await expect(saveActual).toBeDisabled();
  await page.clock.fastForward(90000);
  await page.getByRole('button', {name:'Stop labor timer', exact:true}).click();
  await page.getByRole('button', {name:'Start fitting timer', exact:true}).click();
  await page.clock.fastForward(30000);
  await page.getByRole('button', {name:'Stop fitting timer', exact:true}).click();
  await page.locator('#actual-observed-on').fill('2026-01-03');
  await page.locator('#actual-no-materials').check();
  await saveActual.click();
  const [first] = await readQuotes(page);
  expect(first.actual.observation).toMatchObject({labor:90, fitting:30, methods:{labor:'timer', fitting:'timer'}});
  await expect(page.locator('#actual-materials')).toHaveText('$0.00');

  await page.locator('#new-quote').click();
  await page.locator('#quote-service').fill('shorten  skirt');
  await saveDraft.click();
  await page.locator('#actual-labor-minutes').fill('2.5');
  await page.locator('#actual-fitting-minutes').fill('0');
  await page.locator('#actual-observed-on').fill('2026-01-04');
  await saveActual.click();
  await expect(page.locator('#quote-observed-average')).toHaveText('Saved average from 2 jobs: 2 min hands-on labor and 0.25 min fitting.');
  await page.getByRole('button', {name:'Use observed average'}).click();
  await expect(page.locator('#quote-time-basis')).toContainText('2 recorded jobs');
  await expect(page.locator('#result-cost')).toHaveText('$15.94');
  await expect(page.locator('#quote-hours')).toHaveAttribute('readonly', '');
  await enter(page, {price:70});
  await confirmQuote(page);
  await expect(page.locator('#comparison-price')).toHaveText('$70.00');

  await page.locator('#new-quote').click();
  await page.locator('#quote-service').fill('Repair jacket');
  await expect(page.getByRole('button', {name:'Use observed average'})).toBeDisabled();
  await expect(page.locator('#quote-observed-average')).toHaveText('No saved time observations for this service.');
});
