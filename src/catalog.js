import { serviceGroups, services } from './catalog-data.js';

const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const requestFields = [
  ['Service', 'serviceName'],
  ['Garment', 'garment'],
  ['Your idea', 'notes'],
  ['Condition, fabric & previous changes', 'condition'],
  ['Details to preserve', 'preserve'],
  ['Preferred fit & measurements', 'fit'],
  ['Inspiration references', 'inspiration'],
  ['Budget range', 'budget'],
  ['Requested date', 'requestedDate'],
  ['Leftover fabric', 'leftovers'],
];
const garmentReview = 'Garment review required. Feasibility, price, and timing are unconfirmed.';
const searchWords = value => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

export function catalogRequestSummary(request, connected = false) {
  const fields = requestFields.filter(([, key]) => request[key]);
  return `<div class="summary"><strong>${safe(request.customer.name)}</strong> · ${safe(request.customer.email)}<br>${fields.map(([label, key])=>`<strong>${connected && key === 'fit' ? 'Preferred fit' : label}:</strong> ${safe(request[key])}`).join('<br>')}<br><br>${garmentReview}</div>`;
}

export function downloadCatalogRequest(request, connected = false) {
  const fields = requestFields.filter(([, key]) => key !== 'fit' && request[key]);
  const content = [
    connected ? 'CraftNDetail service request' : 'CraftNDetail classroom demo request',
    garmentReview,
    ...fields.map(([label, key]) => `${label}: ${request[key]}`),
  ].join('\n\n');
  const url = URL.createObjectURL(new Blob([content], {type: 'text/plain;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = connected ? 'CraftNDetail-service-request.txt' : 'CraftNDetail-demo-request.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function initializeCatalog({reviewRequest, getProfile, connected = false}) {
  document.querySelector('nav').insertAdjacentHTML('afterbegin','<button class="nav-link" data-page="catalog">Services</button>');
  document.querySelector('main').insertAdjacentHTML('afterbegin',`<section id="catalog-page" hidden>
    <div class="catalog-hero"><div><p class="eyebrow">CRAFTNDETAIL SERVICE CATALOG</p><h1>Love the piece.<br><em>Imagine the possibilities.</em></h1><p>A thrift-store find. A well-loved favorite. An idea you can’t stop thinking about. Explore ways to make it yours.</p>${reviewRequest ? '<button class="primary catalog-start" id="catalog-unsure">Describe my own idea <span aria-hidden="true">→</span></button>' : ''}</div><aside class="catalog-note"><span class="eyebrow">FROM FOUND TO FAVORITE</span><h2>“I love this piece—<br>here’s what it could become.”</h2>${reviewRequest ? '<p>Start with the change you have in mind. We’ll help you put the details into words.</p>' : ''}<p class="field-note">Potential services · Every garment needs review before feasibility, price, or timing can be confirmed.</p></aside></div>
    <div class="catalog-controls"><label for="catalog-search">Find a service or an idea</label><input type="search" id="catalog-search" maxlength="120" placeholder="Try denim, pockets, vintage, or a shorter hem…"/><div class="catalog-filters" role="group" aria-label="Filter services by category"><button class="filter-btn selected" data-category="all" aria-pressed="true">All services</button>${serviceGroups.map(g=>`<button class="filter-btn" data-category="${g.id}" aria-pressed="false">${safe(g.name)}</button>`).join('')}</div><div class="catalog-results-bar"><p id="catalog-count" role="status" aria-live="polite"></p><button class="text-button" id="catalog-reset">Clear filters</button></div></div>
    <div id="catalog-results"></div>
    <div class="quick-links"><button class="secondary" data-page="design">See the skirt example →</button><p>Explore a prepared before-and-after concept${reviewRequest ? ', or describe a different project from the catalog' : ''}.</p></div>
  </section>`);
  document.querySelector('#design-page .quick-links').insertAdjacentHTML('beforebegin','<div class="catalog-design-link"><button class="secondary" data-page="catalog">Browse all 48 services →</button></div>');
  const search = document.querySelector('#catalog-search');
  const results = document.querySelector('#catalog-results');
  let category = 'all';

  function render() {
    const query = search.value.trim();
    const terms = searchWords(query);
    const matches = services.filter(service => {
      if (category !== 'all' && service.category !== category) return false;
      const searchable = searchWords([service.name, service.need, service.options, service.review, service.categoryName].join(' ')).join(' ');
      return terms.every(term => searchable.includes(term));
    });
    document.querySelector('#catalog-count').textContent = `${matches.length} of ${services.length} services${terms.length ? ` matching “${query}”` : ''}`;
    results.innerHTML = matches.length ? serviceGroups.map(g=>{
      const groupMatches = matches.filter(s=>s.category===g.id);
      return groupMatches.length ? `<section class="catalog-group" aria-labelledby="catalog-${g.id}"><div class="catalog-group-heading"><h2 id="catalog-${g.id}">${safe(g.name)}</h2><p>${safe(g.description)}</p></div><div class="catalog-grid">${groupMatches.map(s=>`<article class="panel service-card"><p class="service-need">“${safe(s.need)}”</p><h3>${safe(s.name)}</h3><p>${safe(s.options)}.</p><details><summary>What to consider</summary><p>${safe(s.review)}</p></details>${reviewRequest ? `<button class="secondary" data-idea="${s.id}" aria-label="Describe my idea: ${safe(s.name)}">Describe my idea <span aria-hidden="true">→</span></button>` : ''}</article>`).join('')}</div></section>` : '';
    }).join('') : reviewRequest
      ? '<div class="empty-state"><h2>Your idea can still start here.</h2><p>No services match these filters. Try fewer words, clear the filters, or describe your own idea.</p><button class="secondary" id="catalog-empty-idea">Describe my own idea</button></div>'
      : '<div class="empty-state"><h2>No matching services</h2><p>Try fewer words or clear the filters.</p></div>';
  }
  search.addEventListener('input',render);
  document.querySelector('.catalog-filters').addEventListener('click',event=>{
    const button = event.target.closest('[data-category]'); if (!button) return;
    category = button.dataset.category;
    document.querySelectorAll('[data-category]').forEach(b=>{b.classList.toggle('selected',b===button);b.setAttribute('aria-pressed',String(b===button));});render();
  });
  document.querySelector('#catalog-reset').addEventListener('click',()=>{search.value='';document.querySelector('[data-category="all"]').click();search.focus();});
  render();
  if (!reviewRequest) return;

  document.body.insertAdjacentHTML('beforeend',`<dialog id="catalog-idea-dialog" aria-labelledby="catalog-idea-title"><form id="catalog-idea-form">
    <button class="close" type="button" data-close aria-label="Close service idea">×</button><h2 id="catalog-idea-title">Describe your idea</h2>
    <p id="idea-selected-service" hidden></p>
    <p class="muted">Two quick answers are enough.${connected ? '' : ' Use fictional details for this demo.'}</p>
    <label for="idea-garment">What piece are we working on? <span>(required)</span></label><input id="idea-garment" name="garment" maxlength="150" required autofocus placeholder="An oversized striped shirt"/>
    <label for="idea-notes">What would you like done? <span>(required)</span></label><textarea id="idea-notes" name="notes" maxlength="1500" rows="3" required placeholder="Turn it into a tie-front top"></textarea>
    <details class="idea-details"><summary>Add optional details</summary>
      <label for="idea-service">Service to explore</label><select id="idea-service" name="serviceId" aria-describedby="idea-service-note"><option value="">My own idea / not sure yet</option>${serviceGroups.map(g=>`<optgroup label="${safe(g.name)}">${services.filter(s=>s.category===g.id).map(s=>`<option value="${s.id}">${safe(s.name)}</option>`).join('')}</optgroup>`).join('')}</select><p class="field-note" id="idea-service-note"></p>
      <label for="idea-condition">Condition, fabric label & previous alterations</label><textarea id="idea-condition" name="condition" maxlength="700" rows="2" placeholder="Cotton label; small tear near the hem; no known alterations"></textarea>
      <label for="idea-preserve">What should we preserve?</label><input id="idea-preserve" name="preserve" maxlength="400" placeholder="Original buttons, embroidery, pockets, or sentimental details"/>
      <label for="idea-fit">${connected ? 'Preferred fit' : 'Preferred fit & measurements'}</label><textarea id="idea-fit" name="fit" maxlength="700" rows="2" placeholder="Relaxed fit; waist-length hem.${connected ? '' : ' Include units for any measurements.'}"></textarea>${connected ? '<p class="field-note">Save body measurements in Customer fitting.</p>' : ''}
      <label for="idea-inspiration">Inspiration links or descriptions</label><textarea id="idea-inspiration" name="inspiration" maxlength="1000" rows="2" placeholder="A reference link, photo description, or the details you like"></textarea>
      <div class="form-row"><div><label for="idea-budget">Budget range <span>(optional)</span></label><input id="idea-budget" name="budget" maxlength="100" placeholder="e.g., $40–$70; flexible"/></div><div><label for="idea-date">Requested date <span>(optional)</span></label><input type="date" id="idea-date" name="requestedDate" min="2000-01-01" max="2100-12-31"/></div></div><p class="field-note">Your preferences help start the conversation; they are not a quote or promised completion date.</p>
      <label for="idea-leftovers">Leftover fabric preference</label><select id="idea-leftovers" name="leftovers"><option value="">No preference</option><option>Discuss with me</option><option>Return leftover fabric to me</option><option>Explore a matching accessory</option></select>
    </details><button class="primary" type="submit">Review my idea <span aria-hidden="true">→</span></button>
  </form></dialog>`);

  const dialog = document.querySelector('#catalog-idea-dialog');
  const form = document.querySelector('#catalog-idea-form');
  const selection = document.querySelector('#idea-service');
  const details = form.querySelector('.idea-details');
  const selectedService = form.querySelector('#idea-selected-service');

  function refreshServiceNote() {
    const service = services.find(s=>s.id===selection.value);
    selectedService.hidden = !service;
    selectedService.textContent = service?.name || '';
    document.querySelector('#idea-service-note').textContent = service ? `${service.options}. ${service.review}` : 'You don’t need the tailoring term. Describe the piece and the change you have in mind.';
  }
  function openIdea(id) {
    if (id !== undefined) selection.value = id;
    refreshServiceNote();
    dialog.showModal();
  }
  document.querySelector('#catalog-unsure').addEventListener('click',()=>openIdea(''));
  results.addEventListener('click',event=>{const button=event.target.closest('[data-idea]');if(button)openIdea(button.dataset.idea);if(event.target.closest('#catalog-empty-idea'))openIdea('');});
  selection.addEventListener('change',refreshServiceNote);
  for (const id of ['idea-garment','idea-notes']) document.querySelector(`#${id}`).addEventListener('input',event=>event.target.setCustomValidity(''));
  form.addEventListener('submit',event=>{
    event.preventDefault();
    for (const id of ['idea-garment','idea-notes']) {const field=document.querySelector(`#${id}`);if(!field.value.trim()){field.setCustomValidity('Please describe this in a few words.');field.reportValidity();return;}}
    const fields=Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,value.trim()]));
    const service=services.find(s=>s.id===fields.serviceId);
    const request={...fields,id:crypto.randomUUID(),createdAt:new Date().toISOString(),kind:'catalog',serviceName:service?.name||'My own clothing idea',category:service?.category||'custom-idea',customer:{...getProfile()},change:service?.name||'Discuss my clothing idea',status:'Demo — awaiting garment review'};
    dialog.close();
    reviewRequest(request, {
      edit: () => openIdea(),
      saved: () => {
        form.reset();
        details.open = false;
      },
    });
  });
}
