const quoteStorageKey = 'cnd-service-quotes';
const quoteFields = [
  ['materials', 'Hypothetical material allowance ($)', 5, '0.01', 1000000],
  ['hours', 'Estimated hands-on labor hours', 1, '0.01', 10000],
  ['rate', 'Estimated hourly labor rate ($)', 25, '0.01', 1000000],
  ['overhead', 'Estimated overhead allocation ($)', 10, '0.01', 1000000],
  ['fitting', 'Estimated fitting time (minutes)', 0, '1', 600000],
  ['margin', 'Target profit margin (%)', 30, '0.01', 99.99],
  ['price', 'Fixed quoted price ($)', 60, '0.01', 1000000000000000],
];
const comparisonRows = [
  ['materials', 'Materials'], ['labor', 'Hands-on labor'], ['fitting', 'Fitting'],
  ['overhead', 'Overhead'], ['total', 'Total cost'], ['variance', 'Cost variance'],
  ['profit', 'Profit'], ['margin', 'Profit margin'],
];
const timeTypes = ['labor', 'fitting'];
const serviceKey = service => service.trim().replace(/\s+/g, ' ').toLowerCase();
const margin = (profit, price) => price ? profit / price * 100 : null;
const percent = value => value === null ? 'Undefined (zero price)' : `${value.toFixed(2)}%`;
const totalMaterials = records => records.reduce((sum, row) => sum + row.price / row.packageQuantity * row.used, 0);
const isSourceBacked = row => row.basis === 'source' && Boolean(row.reference && row.date);
const hasUnverifiedMaterials = (values, materials) => materials.length
  ? materials.some(row => !isSourceBacked(row)) : values.materials > 0;
const estimateSnapshot = ({ values, materials = [], observed = null }) => ({ values, materials, observed });

function jobCosts(materials, laborHours, fittingMinutes, rate, overhead) {
  const labor = laborHours === null || rate === null ? null : laborHours * rate;
  const fitting = fittingMinutes === 0 ? 0 : fittingMinutes === null || rate === null ? null : fittingMinutes / 60 * rate;
  const known = [materials, labor, fitting, overhead].every(Number.isFinite);
  return { materials, labor, fitting, overhead, total: known ? materials + labor + fitting + overhead : null };
}

function estimateCosts(values, materials, observed) {
  return jobCosts(
    materials.length ? totalMaterials(materials) : values.materials,
    observed ? observed.labor / 3600 : values.hours,
    observed ? observed.fitting / 60 : values.fitting,
    values.rate, values.overhead,
  );
}

export function initializeServiceQuotes({ $, $$, read, save, escape, toast, money, account }) {
  function storedQuotes() {
    const records = account ? account.getStudio().quotes : read(quoteStorageKey, []);
    return Array.isArray(records) ? records : [];
  }

  let activeQuote = null;
  let observedEstimate = null;
  let estimateDirty = false;
  let timer = null;
  let interval;
  let timeMethods = {};

  $('nav').insertAdjacentHTML('beforeend', '<button class="nav-link" data-page="quotes">Service quotes</button>');
  $('main').insertAdjacentHTML('beforeend', `<section id="quotes-page" hidden>
    <div class="intro"><div><p class="eyebrow">STAFF · VENTURE ECONOMICS</p><h1>Service Quote<br><em>Calculator.</em></h1><p>Build estimates, record job costs, and compare profit at the set customer price.</p></div><button class="secondary" id="new-quote">+ New quote</button></div>
    <p class="upload-note">Starting figures are hypothetical examples. ${account ? 'Quotes are shared with employees.' : 'Records stay in this browser.'} Tailor approval is required before confirmation.</p>
    <div class="quote-layout"><div>
      <form class="panel quote-form" id="quote-form">
        <h2>The service & costs</h2>
        <label for="quote-service">Alteration or repair service</label><input id="quote-service" list="quote-services" required maxlength="120" value="Shorten skirt"/><datalist id="quote-services"><option value="Shorten skirt"></option><option value="Hem trousers"></option><option value="Replace zipper"></option><option value="Repair seam"></option></datalist>
        <div class="quote-inputs">${quoteFields.map(([key, label, value, step, max]) => `<div><label for="quote-${key}">${label}</label><input id="quote-${key}" type="number" min="0" max="${max}" step="${step}" required value="${value}"/></div>`).join('')}</div>
        <section class="quote-section">
          <h3>Estimated materials</h3>
          <p class="field-note" id="quote-material-mode"></p>
          <div id="quote-material-records"></div>
          <button type="button" class="secondary" id="add-quote-material">Add estimated material</button>
        </section>
        <section class="quote-section">
          <h3>Service-time estimate</h3>
          <p class="field-note">Keep hands-on labor and fitting time separate. Both use the hourly labor rate.</p>
          <p class="field-note" id="quote-observed-average"></p>
          <p class="field-note" id="quote-time-basis"></p>
          <div class="quote-controls">
            <button type="button" class="secondary" id="use-observed">Use observed average</button>
            <button type="button" class="text-button" id="use-manual" hidden>Enter estimated times</button>
          </div>
        </section>
        <button type="button" class="secondary" id="use-suggested">Use suggested price as fixed quote</button>
        <p id="quote-error" role="alert" class="field-note"></p>
        <p id="quote-evidence" role="status" class="quote-warning" hidden></p>
        <div class="quote-approval"><h3>Tailor review</h3><label for="quote-tailor">Approving tailor’s name</label><input id="quote-tailor" maxlength="80" autocomplete="off"/><label class="quote-check"><input id="quote-approved" type="checkbox"/> I am the reviewing tailor and approve this service, costs and fixed quoted price.</label><p class="field-note">Quote edits require fresh approval.${account ? '' : ' The approval record is stored locally.'}</p></div>
        <div class="quote-actions"><button type="submit" class="secondary">Save draft quote</button><button type="button" class="primary" id="confirm-quote" disabled>Confirm approved quote</button></div>
        <p id="quote-status" role="status" class="field-note">Unsaved draft · awaiting tailor approval</p>
      </form>
      <form class="panel quote-form quote-section" id="actual-form">
        <h2>Actual job records</h2>
        <p class="field-note" id="actual-context"></p>
        <fieldset class="quote-fieldset" id="actual-fields" disabled>
          <legend class="quote-legend">Job measurements and costs</legend>
          <h3>Materials used</h3>
          <p class="field-note">Use the package price and quantity from your source and enter the quantity actually used.</p>
          <label class="quote-check"><input type="checkbox" id="actual-no-materials"/> This job used no materials.</label>
          <div id="actual-material-records"></div>
          <button type="button" class="secondary" id="add-actual-material">Add actual material</button>
          <section class="quote-section">
            <h3>Time observation</h3>
            <p class="field-note">Enter completed job durations manually or start a timer for each activity. Record hands-on work and fitting in separate, non-overlapping totals. Enter 0 for fitting if none took place.</p>
            <div class="quote-inputs">
              ${timeTypes.map(type => `<div>
                <label for="actual-${type}-minutes">Observed ${type === 'labor' ? 'hands-on labor' : 'fitting'} (minutes)</label>
                <input id="actual-${type}-minutes" type="number" min="0" max="600000" step="any"/>
                <button type="button" class="secondary" data-quote-timer="${type}">Start ${type} timer</button>
                <p class="field-note" id="actual-${type}-method"></p>
              </div>`).join('')}
              <div><label for="actual-observed-on">Observation date</label><input type="date" id="actual-observed-on"/></div>
            </div>
            <p class="field-note" id="actual-timer" role="timer"></p>
          </section>
          <div class="quote-inputs">
            <div><label for="actual-rate">Actual hourly labor rate ($)</label><input id="actual-rate" type="number" min="0" max="1000000" step="0.01"/></div>
            <div><label for="actual-overhead-input">Actual overhead allocation ($)</label><input id="actual-overhead-input" type="number" min="0" max="1000000" step="0.01"/></div>
          </div>
          <p class="field-note">Enter 0 for a known zero cost. A blank field leaves that cost pending.</p>
          <button type="submit" class="primary" id="save-actual">Save actual job records</button>
        </fieldset>
        <p class="field-note" id="actual-status" role="status"></p>
        <p class="field-note" id="actual-error" role="alert"></p>
      </form>
    </div><aside class="panel quote-results">
      <p class="eyebrow">QUOTE ECONOMICS · USD</p>
      <h2>Pricing estimate</h2>
      <dl>${[['cost','Total estimated cost'],['suggested','Suggested customer price'],['profit','Estimated profit at suggested price'],['margin','Profit margin at suggested price']].map(([key,label])=>`<div><dt>${label}</dt><dd id="result-${key}">—</dd></div>`).join('')}</dl>
      <p class="field-note">The suggested price divides estimated cost by one minus the target margin, then rounds up to the nearest cent.</p>
      <h3>Fitting time at a fixed quote</h3>
      <dl>${[['fixed','Fixed quoted price'],['before','Profit without additional fitting'],['fitting','Additional fitting cost / profit reduction'],['fixed-profit','Profit after additional fitting'],['fixed-margin','Profit margin at fixed quote']].map(([key,label])=>`<div><dt>${label}</dt><dd id="result-${key}">—</dd></div>`).join('')}</dl>
      <p id="quote-loss" role="status" class="field-note"></p>
      <h3>Estimated vs. actual profitability</h3>
      <p class="field-note" id="comparison-context"></p>
      <p class="field-note"><strong>Fixed comparison price <span id="comparison-price">—</span></strong></p>
      <table class="quote-comparison"><thead><tr><th scope="col">Metric</th><th scope="col">Estimated</th><th scope="col">Actual</th></tr></thead>
      <tbody>${comparisonRows.map(([key, label]) => `<tr><th scope="row">${label}</th><td id="estimated-${key}">—</td><td id="actual-${key}">—</td></tr>`).join('')}</tbody></table>
      <p id="actual-evidence" role="status" class="quote-warning" hidden></p>
      <p class="field-note">Cost variance is actual cost minus estimated cost. Positive variance means the job cost more than estimated. Profit margin uses the fixed price and is undefined at zero price.</p>
    </aside></div>
    <section class="quote-saved"><h2>Saved service quotes</h2><p class="upload-note">Opening a saved quote starts a review. Saving changes to its estimate as a draft removes its previous confirmation.</p><div id="quote-list"></div></section>
  </section>`);

  const quoteForm = $('#quote-form');
  const actualForm = $('#actual-form');
  const materialList = kind => $(`#${kind}-material-records`);
  const timesInput = type => $(`#actual-${type}-minutes`);

  function addMaterial(kind, record = {}) {
    const id = `${kind}-material-${crypto.randomUUID()}`;
    const list = materialList(kind);
    list.insertAdjacentHTML('beforeend', `<fieldset class="quote-material">
      <legend>Material</legend>
      <div class="quote-inputs">
        <div><label for="${id}-name">Material name</label><input id="${id}-name" data-material="name" required maxlength="120" value="${escape(record.name)}"/></div>
        <div><label for="${id}-supplier">Supplier</label><input id="${id}-supplier" data-material="supplier" maxlength="120" value="${escape(record.supplier)}"/></div>
        <div><label for="${id}-price">Package price ($)</label><input id="${id}-price" data-material="price" type="number" min="0" max="1000000" step="0.01" required value="${escape(record.price)}"/></div>
        <div><label for="${id}-package">Package quantity</label><input id="${id}-package" data-material="packageQuantity" type="number" min="0.000001" max="1000000" step="any" required value="${escape(record.packageQuantity)}"/></div>
        <div><label for="${id}-unit">Unit of measure</label><input id="${id}-unit" data-material="unit" required maxlength="40" value="${escape(record.unit)}" placeholder="e.g. yards, pieces"/></div>
        <div><label for="${id}-used">Quantity used</label><input id="${id}-used" data-material="used" type="number" min="0" max="1000000" step="any" required value="${escape(record.used)}"/></div>
        <div><label for="${id}-basis">Price basis</label><select id="${id}-basis" data-material="basis"><option value="hypothetical">Hypothetical</option><option value="source"${record.basis === 'source' ? ' selected' : ''}>Source-backed</option></select></div>
        <div><label for="${id}-reference">Source reference</label><input id="${id}-reference" data-material="reference" maxlength="300" value="${escape(record.reference)}" placeholder="Receipt, invoice, or supplier listing"/></div>
        <div><label for="${id}-date">Recorded date</label><input id="${id}-date" data-material="date" type="date" value="${escape(record.date)}"/></div>
      </div>
      <p class="field-note" data-material-cost></p>
      <button type="button" class="text-button" data-remove-material>Remove material</button>
    </fieldset>`);
    return list.lastElementChild;
  }

  function readMaterials(kind) {
    return $$('.quote-material', materialList(kind)).map(row => {
      const field = key => $(`[data-material="${key}"]`, row);
      const record = Object.fromEntries($$('[data-material]', row).map(input => [
        input.dataset.material, input.type === 'number' ? input.valueAsNumber : input.value.trim(),
      ]));
      const sourced = record.basis === 'source';
      for (const key of ['reference', 'date']) field(key).required = sourced;
      for (const key of ['name', 'unit', 'reference']) {
        const input = field(key);
        input.setCustomValidity(input.required && !record[key] ? 'Enter a value.' : '');
      }
      const unitCost = record.price / record.packageQuantity;
      const lineCost = unitCost * record.used;
      const unitLabel = Number.isFinite(unitCost) ? `$${unitCost.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 12})} per ${record.unit || 'unit'}` : 'Unit cost pending';
      $('[data-material-cost]', row).textContent = `${unitLabel} · Material cost ${Number.isFinite(lineCost) ? money(lineCost) : 'pending'}`;
      return record;
    });
  }

  function observedAverage() {
    const service = serviceKey($('#quote-service').value);
    const samples = storedQuotes().filter(quote => serviceKey(quote.service) === service && quote.actual?.observation)
      .map(quote => ({ quoteId: quote.id, ...quote.actual.observation }));
    if (!samples.length) return null;
    return {
      count: samples.length, samples,
      labor: samples.reduce((sum, sample) => sum + sample.labor, 0) / samples.length,
      fitting: samples.reduce((sum, sample) => sum + sample.fitting, 0) / samples.length,
    };
  }

  function quoteEstimate() {
    const materials = readMaterials('quote');
    const manualMaterials = $('#quote-materials');
    manualMaterials.disabled = materials.length > 0;
    $('#quote-material-mode').textContent = materials.length
      ? 'Material records supply the estimate.' : 'The allowance above is used until you add material records.';
    if (!$('#quote-service').value.trim() || !quoteForm.checkValidity()) return null;
    const values = Object.fromEntries(quoteFields.map(([key, , fallback]) => {
      const input = $(`#quote-${key}`);
      return [key, Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : fallback];
    }));
    return { values, materials, observed: observedEstimate };
  }

  function renderComparison(estimate) {
    const actual = activeQuote?.actual;
    const baseline = actual?.baseline ?? activeQuote ?? estimate;
    const price = baseline?.values.price;
    const expected = baseline ? estimateCosts(baseline.values, baseline.materials ?? [], baseline.observed) : null;
    const materials = actual?.noMaterials ? 0 : actual?.materials.length && actual.materials.every(isSourceBacked)
      ? totalMaterials(actual.materials) : null;
    const observation = actual?.observation;
    const outcome = jobCosts(materials, observation ? observation.labor / 3600 : null,
      observation ? observation.fitting / 60 : null, actual?.rate ?? null, actual?.overhead ?? null);

    function comparisonValues(costs, reference) {
      const profit = costs.total === null ? null : price - costs.total;
      return {
        ...costs, variance: costs.total === null || reference === null ? null : costs.total - reference,
        profit, margin: profit === null ? 'Pending' : percent(margin(profit, price)),
      };
    }
    const expectedValues = expected && comparisonValues(expected, expected.total);
    const actualValues = comparisonValues(outcome, expected?.total ?? null);
    for (const [key] of comparisonRows) {
      const display = (value, fallback) => typeof value === 'number' ? money(value) : value ?? fallback;
      $(`#estimated-${key}`).textContent = display(expectedValues?.[key], '—');
      $(`#actual-${key}`).textContent = display(actualValues[key], 'Pending');
    }
    $('#comparison-price').textContent = baseline ? money(price) : '—';
    $('#comparison-context').textContent = actual?.baseline
      ? 'Both columns use the confirmed estimate and price captured for these actual records.'
      : activeQuote ? 'Both columns use the saved quote. The comparison price is captured once the quote is confirmed and actuals are saved.'
        : 'Save a quote to record actual costs at its fixed price.';
    const warnings = [];
    if (actual?.materials.some(row => !isSourceBacked(row))) warnings.push('Actual material costs are pending until every price has a source and date.');
    if (!observation) warnings.push('Actual time costs require a saved observation.');
    if (actual?.baseline && (hasUnverifiedMaterials(baseline.values, baseline.materials) || !baseline.observed)) {
      warnings.push('The saved comparison estimate includes hypothetical material prices or manually estimated times.');
    }
    if (outcome.total === null) warnings.push('Actual totals and profit are pending until all costs are recorded.');
    const warning = $('#actual-evidence');
    warning.textContent = warnings.join(' ');
    warning.hidden = !activeQuote || !warnings.length;
  }

  function updateQuote() {
    const average = observedAverage();
    $('#use-observed').disabled = !average;
    const minutes = seconds => (seconds / 60).toLocaleString('en-US', { maximumFractionDigits: 2 });
    $('#quote-observed-average').textContent = average
      ? `Saved average from ${average.count} job${average.count === 1 ? '' : 's'}: ${minutes(average.labor)} min hands-on labor and ${minutes(average.fitting)} min fitting.`
      : 'No saved time observations for this service.';
    $('#quote-time-basis').textContent = observedEstimate
      ? `Using a saved average from ${observedEstimate.count} recorded job${observedEstimate.count === 1 ? '' : 's'}.`
      : 'Using manually estimated labor and fitting times.';
    $('#use-manual').hidden = !observedEstimate;
    $('#quote-hours').readOnly = $('#quote-fitting').readOnly = Boolean(observedEstimate);

    const q = quoteEstimate();
    const wrongService = activeQuote?.actual && serviceKey(activeQuote.service) !== serviceKey($('#quote-service').value);
    $('#quote-error').textContent = wrongService
      ? 'This quote has actual job records. Start a new quote for a different service.'
      : q ? '' : 'Enter a service and valid figures. Source-backed prices require a source reference and recorded date.';
    $('#use-suggested').disabled = !q;
    $('#confirm-quote').disabled = !q || Boolean(wrongService) || !$('#quote-approved').checked || !$('#quote-tailor').value.trim();
    const warnings = [];
    if (q && hasUnverifiedMaterials(q.values, q.materials)) warnings.push('This quote includes hypothetical or unverified material prices.');
    if (!observedEstimate) warnings.push('Labor and fitting times are estimates without a saved observation basis.');
    const evidence = $('#quote-evidence');
    evidence.textContent = warnings.join(' ');
    evidence.hidden = !warnings.length;

    let results = {};
    if (q) {
      const costs = estimateCosts(q.values, q.materials, q.observed);
      const { price, margin: target } = q.values;
      const suggested = Math.max(0, Math.ceil(costs.total / (1 - target / 100) * 100 - 1e-8) / 100);
      const fixedProfit = price - costs.total;
      results = {
        cost: money(costs.total), suggested: money(suggested), profit: money(suggested - costs.total),
        margin: percent(margin(suggested - costs.total, suggested)), fixed: money(price),
        before: money(fixedProfit + costs.fitting), fitting: money(costs.fitting),
        'fixed-profit': money(fixedProfit), 'fixed-margin': percent(margin(fixedProfit, price)),
      };
      $('#quote-loss').textContent = fixedProfit < 0 ? 'This fixed quote would make an estimated loss. Review costs or pricing before approval.' : '';
      $('#use-suggested').dataset.price = suggested.toFixed(2);
    } else {
      $('#quote-loss').textContent = '';
    }
    $$('.quote-results dd').forEach(el => { el.textContent = results[el.id.replace('result-', '')] ?? '—'; });
    renderComparison(q);
    $('#actual-fields').disabled = !activeQuote || estimateDirty;
    $('#actual-context').textContent = !activeQuote ? 'Save a draft or confirm the quote to record actuals.'
      : estimateDirty ? 'Save the estimate changes or reopen the saved quote to record actuals.'
        : `Recording actuals for ${activeQuote.service}. Saving actuals leaves the quote and tailor approval intact.`;
  }

  function setObserved(observed) {
    observedEstimate = observed;
    if (observed) {
      $('#quote-hours').value = Number((observed.labor / 3600).toFixed(6));
      $('#quote-fitting').value = Number((observed.fitting / 60).toFixed(4));
    }
  }

  function resetApproval() {
    $('#quote-approved').checked = false;
    $('#quote-tailor').value = '';
    $('#quote-status').textContent = 'Unsaved draft · awaiting tailor approval';
  }

  function estimateChanged() {
    stopTimer(true);
    estimateDirty = true;
    resetApproval();
    updateQuote();
  }

  function renderQuotes() {
    const quotes = storedQuotes();
    $('#quote-list').innerHTML = quotes.length ? quotes.map(q => {
      const needsEvidence = hasUnverifiedMaterials(q.values, q.materials ?? []) || !q.observed;
      const status = q.status === 'confirmed' ? (account ? 'Confirmed · tailor approved' : 'Confirmed · local tailor approval') : 'Draft · awaiting approval';
      return `<article class="panel request-card"><span class="pill">${status}</span><h3>${escape(q.service)}</h3><p>Fixed quote: ${money(Number(q.values.price))}${q.status === 'confirmed' ? `<br>Approved by ${escape(q.tailor)} · ${escape(new Date(q.approvedAt).toLocaleString())}` : ''}</p>${needsEvidence ? '<p class="field-note">Includes hypothetical costs or estimated times.</p>' : ''}<button type="button" class="secondary" data-open-quote="${escape(q.id)}">Open quote</button> <button type="button" class="text-button" data-delete-quote="${escape(q.id)}">Delete quote</button></article>`;
    }).join('') : '<p class="upload-note">No saved service quotes yet.</p>';
  }

  async function refresh() {
    if (account) await account.refresh();
    renderQuotes();
    updateQuote();
  }

  async function writeConnectedQuote(mutation) {
    const section = $('#quotes-page');
    if (section.inert) return false;
    section.inert = true;
    try {
      await mutation();
      return true;
    } catch (error) {
      if (error.status === 409) await refresh().catch(() => {});
      toast(error.message);
      return false;
    } finally {
      section.inert = false;
    }
  }

  async function writeQuote(record) {
    const quotes = storedQuotes();
    if (activeQuote && JSON.stringify(quotes.find(q => q.id === activeQuote.id)) !== JSON.stringify(activeQuote)) {
      toast('This quote has changed. Reopen the saved quote before editing.');
      renderQuotes();
      return false;
    }
    if (account) {
      if (!await writeConnectedQuote(() => account.saveQuote(record))) return false;
      activeQuote = storedQuotes().find(quote => quote.id === record.id);
    } else {
      if (!save(quoteStorageKey, [record, ...quotes.filter(q => q.id !== record.id)])) return false;
      activeQuote = record;
    }
    renderQuotes();
    return true;
  }

  async function saveEstimate(confirmed) {
    const estimate = quoteEstimate();
    if (!quoteForm.reportValidity() || !estimate) return;
    const service = $('#quote-service').value.trim();
    if (activeQuote?.actual && serviceKey(activeQuote.service) !== serviceKey(service)) return;
    const tailor = $('#quote-tailor').value.trim();
    if (confirmed && (!$('#quote-approved').checked || !tailor)) return;
    const record = {
      ...activeQuote, ...estimate, id: activeQuote?.id || crypto.randomUUID(), service,
      status: confirmed ? 'confirmed' : 'draft', tailor: confirmed ? tailor : null,
      approvedAt: confirmed ? new Date().toISOString() : null,
    };
    if (confirmed && record.actual && !record.actual.baseline) {
      record.actual = { ...record.actual, baseline: estimateSnapshot(record) };
    }
    if (!await writeQuote(record)) return;
    estimateDirty = false;
    updateQuote();
    $('#quote-status').textContent = confirmed ? `Confirmed${account ? '' : ' locally'} with tailor approval by ${tailor}.` : 'Draft saved · awaiting tailor approval';
    toast(`${confirmed ? 'Approved quote confirmed' : 'Draft quote saved'}${account ? '.' : ' in this browser.'}`);
  }

  function renderTimer() {
    const elapsed = timer ? Math.floor((performance.now() - timer.started) / 1000) : 0;
    $('#actual-timer').textContent = timer
      ? `${timer.type === 'labor' ? 'Labor' : 'Fitting'} timer running · ${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`
      : '';
    for (const button of $$('[data-quote-timer]', actualForm)) {
      const type = button.dataset.quoteTimer;
      button.disabled = Boolean(timer && timer.type !== type);
      button.textContent = `${timer?.type === type ? 'Stop' : 'Start'} ${type} timer`;
      timesInput(type).readOnly = Boolean(timer);
    }
    $('#save-actual').disabled = Boolean(timer);
  }

  function renderTimeMethods() {
    for (const type of timeTypes) {
      const method = { timer: 'Timer', manual: 'Manual entry', mixed: 'Manual entry and timer' }[timeMethods[type]];
      $(`#actual-${type}-method`).textContent = timesInput(type).value && method ? method : '';
    }
  }

  function stopTimer(recordElapsed) {
    if (!timer) return;
    if (recordElapsed) {
      const { type, started } = timer;
      const elapsed = Math.floor((performance.now() - started) / 1000);
      if (elapsed > 0) {
        const input = timesInput(type);
        const existing = input.valueAsNumber || 0;
        input.value = ((Math.round(existing * 60) + elapsed) / 60).toFixed(4);
        timeMethods[type] = existing && timeMethods[type] !== 'timer' ? 'mixed' : 'timer';
        $('#actual-status').textContent = 'Unsaved job records';
      }
    }
    clearInterval(interval);
    timer = null;
    renderTimer();
    renderTimeMethods();
  }

  function renderActualForm() {
    stopTimer(false);
    actualForm.reset();
    const actual = activeQuote?.actual;
    const observation = actual?.observation;
    timeMethods = { ...observation?.methods };
    for (const type of timeTypes) timesInput(type).value = observation ? Number((observation[type] / 60).toFixed(4)) : '';
    $('#actual-observed-on').value = observation?.date ?? '';
    $('#actual-rate').value = actual?.rate ?? '';
    $('#actual-overhead-input').value = actual?.overhead ?? '';
    $('#actual-no-materials').checked = Boolean(actual?.noMaterials);
    materialList('actual').replaceChildren();
    for (const material of actual?.materials ?? []) addMaterial('actual', material);
    $('#add-actual-material').disabled = Boolean(actual?.noMaterials);
    readMaterials('actual');
    renderTimeMethods();
    $('#actual-error').textContent = '';
    $('#actual-status').textContent = actual ? 'Actual job records saved' : '';
  }

  async function saveActual(event) {
    event.preventDefault();
    if (!activeQuote || estimateDirty || timer) return;
    const materials = readMaterials('actual');
    if (!actualForm.reportValidity()) return;
    const date = $('#actual-observed-on').value;
    const durations = timeTypes.map(type => timesInput(type).valueAsNumber);
    const hasObservation = Boolean(date) || durations.some(Number.isFinite);
    if (hasObservation && (!date || !durations.every(Number.isFinite))) {
      $('#actual-error').textContent = 'Record the observation date and both durations. Enter 0 if an activity did not take place.';
      return;
    }
    const [labor, fitting] = durations.map(minutes => Math.round(minutes * 60));
    if (hasObservation && labor + fitting === 0) {
      $('#actual-error').textContent = 'Record at least one second of observed work or fitting.';
      return;
    }
    const observation = hasObservation ? { labor, fitting, date, methods: { ...timeMethods } } : null;
    const optionalNumber = id => {
      const input = $(`#${id}`);
      return input.value === '' ? null : input.valueAsNumber;
    };
    const noMaterials = $('#actual-no-materials').checked;
    const rate = optionalNumber('actual-rate');
    const overhead = optionalNumber('actual-overhead-input');
    if (!activeQuote.actual && !materials.length && !noMaterials && !observation && rate === null && overhead === null) {
      $('#actual-error').textContent = 'Enter a job observation or cost to save.';
      return;
    }
    const baseline = activeQuote.actual?.baseline ?? (activeQuote.status === 'confirmed' ? estimateSnapshot(activeQuote) : null);
    const actual = { baseline, materials, noMaterials, observation, rate, overhead };
    if (!await writeQuote({ ...activeQuote, actual })) return;
    renderActualForm();
    updateQuote();
    toast(account ? 'Actual job records saved.' : 'Actual job records saved in this browser.');
  }

  function openQuote(record) {
    quoteForm.reset();
    activeQuote = record;
    estimateDirty = false;
    materialList('quote').replaceChildren();
    if (record) {
      $('#quote-service').value = record.service;
      for (const [key] of quoteFields) $(`#quote-${key}`).value = record.values[key];
      for (const material of record.materials ?? []) addMaterial('quote', material);
    }
    setObserved(record?.observed ?? null);
    renderActualForm();
    resetApproval();
    updateQuote();
  }

  quoteForm.addEventListener('input', event => {
    const id = event.target.id;
    if (id === 'quote-approved' || id === 'quote-tailor') {
      $('#quote-status').textContent = 'Unsaved review · confirm to record tailor approval';
      updateQuote();
      return;
    }
    if (id === 'quote-service') leaveObserved();
    estimateChanged();
  });

  function leaveObserved() {
    if (!observedEstimate) return;
    $('#quote-hours').value = Number($('#quote-hours').valueAsNumber.toFixed(2));
    $('#quote-fitting').value = Math.round($('#quote-fitting').valueAsNumber);
    setObserved(null);
  }

  $('#use-observed').addEventListener('click', () => {
    const average = observedAverage();
    if (!average) return;
    setObserved(average);
    estimateChanged();
  });
  $('#use-manual').addEventListener('click', () => {
    leaveObserved();
    estimateChanged();
  });
  $('#use-suggested').addEventListener('click', event => {
    $('#quote-price').value = event.currentTarget.dataset.price;
    estimateChanged();
  });
  $('#add-quote-material').addEventListener('click', () => {
    $('[data-material="name"]', addMaterial('quote')).focus();
    estimateChanged();
  });
  quoteForm.addEventListener('click', event => {
    const button = event.target.closest('[data-remove-material]');
    if (!button) return;
    button.closest('.quote-material').remove();
    $('#add-quote-material').focus();
    estimateChanged();
  });
  quoteForm.addEventListener('submit', event => {
    event.preventDefault();
    saveEstimate(false);
  });
  $('#confirm-quote').addEventListener('click', () => saveEstimate(true));
  $('#new-quote').addEventListener('click', () => openQuote(null));
  $('#quote-list').addEventListener('click', async event => {
    const open = event.target.closest('[data-open-quote]');
    const remove = event.target.closest('[data-delete-quote]');
    const quotes = storedQuotes();
    if (open) {
      const record = quotes.find(quote => quote.id === open.dataset.openQuote);
      if (!record) return renderQuotes();
      openQuote(record);
      quoteForm.scrollIntoView({ behavior: 'smooth' });
    }
    if (remove) {
      const id = remove.dataset.deleteQuote;
      const record = quotes.find(quote => quote.id === id);
      if (account) {
        if (!record || !await writeConnectedQuote(() => account.removeQuote(id, record.revision))) return;
      } else if (!save(quoteStorageKey, quotes.filter(quote => quote.id !== id))) return;
      if (activeQuote?.id === id) {
        activeQuote = null;
        renderActualForm();
        resetApproval();
      }
      renderQuotes();
      updateQuote();
    }
  });

  function actualChanged() {
    readMaterials('actual');
    $('#actual-error').textContent = '';
    $('#actual-status').textContent = 'Unsaved job records';
  }

  actualForm.addEventListener('input', event => {
    if (event.target === $('#actual-no-materials')) {
      const checked = event.target.checked;
      if (checked && materialList('actual').children.length) {
        event.target.checked = false;
        $('#actual-error').textContent = 'Remove the material records before marking the job as using no materials.';
        return;
      }
      $('#add-actual-material').disabled = checked;
    }
    for (const type of timeTypes) {
      if (event.target === timesInput(type)) timeMethods[type] = 'manual';
    }
    renderTimeMethods();
    actualChanged();
  });
  $('#add-actual-material').addEventListener('click', () => {
    $('[data-material="name"]', addMaterial('actual')).focus();
    actualChanged();
  });
  actualForm.addEventListener('click', event => {
    const remove = event.target.closest('[data-remove-material]');
    if (remove) {
      remove.closest('.quote-material').remove();
      $('#add-actual-material').focus();
      actualChanged();
    }
    const button = event.target.closest('[data-quote-timer]');
    if (!button) return;
    const type = button.dataset.quoteTimer;
    if (timer?.type === type) {
      stopTimer(true);
    } else if (!timer && timesInput(type).reportValidity()) {
      timer = { type, started: performance.now() };
      interval = setInterval(renderTimer, 250);
      renderTimer();
    }
  });
  actualForm.addEventListener('submit', saveActual);
  window.addEventListener('storage', event => {
    if (account || (event.key !== quoteStorageKey && event.key !== null)) return;
    renderQuotes();
    updateQuote();
  });

  openQuote(null);
  renderQuotes();
  return { getQuotes: storedQuotes, refresh };
}
