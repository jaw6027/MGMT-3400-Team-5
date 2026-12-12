export function initializeOfflineReferrals(markup) {
  document.querySelector('nav').insertAdjacentHTML('beforeend',
    '<button class="nav-link" type="button" data-page="referrals">Referrals</button>');

  const section = document.createElement('section');
  section.id = 'referrals-page';
  section.hidden = true;
  const frame = document.createElement('iframe');
  frame.title = 'Retailer referral tracker';
  frame.loading = 'lazy';
  frame.style.cssText = 'display:block;width:100%;height:max(640px,78vh);border:1px solid var(--line);border-radius:12px';
  frame.srcdoc = markup;
  section.append(frame);
  document.querySelector('main').append(section);
}
