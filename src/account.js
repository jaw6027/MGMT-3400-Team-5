let account = null;
const lookup = id => document.getElementById(id);

export function currentAccount() {
  return account;
}

async function api(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['X-CND-CSRF'] = token;
  const response = await fetch(`/api/${path}`, {
    method, headers, cache: 'no-store',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.error || 'The account server is unavailable. Please try again.');
    error.status = response.status;
    throw error;
  }
  return result;
}

function mountSignIn(request, reloadForSessionChange, offline) {
  const form = lookup('account-form');
  const buttons = [...document.querySelectorAll('[data-account-mode]')];
  const layout = lookup('account-layout');
  const heading = lookup('account-heading');
  const submit = lookup('account-submit');
  const error = lookup('account-error');
  const name = lookup('account-name');
  const email = lookup('account-email');
  const password = lookup('account-password');
  const headings = { login: 'Customer sign in', register: 'Create customer account', 'employee-login': 'Employee sign in' };
  let mode = 'login';
  layout.dataset.accountActiveMode = mode;

  for (const button of buttons) button.addEventListener('click', () => {
    mode = button.dataset.accountMode;
    layout.dataset.accountActiveMode = mode;
    const registering = mode === 'register';
    const employee = mode === 'employee-login';
    heading.textContent = headings[mode];
    name.disabled = lookup('account-name-field').hidden = !registering;
    name.required = registering;
    email.disabled = lookup('account-email-field').hidden = employee;
    email.required = !employee;
    password.value = '';
    password.autocomplete = registering ? 'new-password' : 'current-password';
    password.minLength = registering ? 12 : 0;
    lookup('account-password-label').textContent = employee ? 'Shared password' : 'Password';
    lookup('account-password-note').hidden = !registering;
    submit.textContent = registering ? 'Create account' : 'Sign in';
    for (const option of buttons) {
      option.hidden = option.dataset.accountMode === mode || (offline && option.dataset.accountMode === 'register');
    }
    error.textContent = '';
    heading.focus();
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = true;
    buttons.forEach(button => { button.disabled = true; });
    error.textContent = '';
    try {
      await request(mode, { method: 'POST', body: Object.fromEntries(new FormData(form)) });
      reloadForSessionChange(true);
    } catch (failure) {
      error.textContent = failure.message;
      submit.disabled = false;
      buttons.forEach(button => { button.disabled = false; });
    }
  });
  if (offline) document.querySelector('[data-account-mode="register"]').hidden = true;
  lookup('account-loading').hidden = true;
  layout.hidden = false;
}

export function showAccountStartupError(error) {
  lookup('account-loading').textContent = error.message || 'CraftNDetail could not be opened.';
  lookup('account-loading').hidden = false;
  lookup('account-layout').hidden = true;
}

export async function initializeAccount({ request = api, offline = false } = {}) {
  const sessionChannel = !offline && typeof BroadcastChannel === 'function' ? new BroadcastChannel('craftndetail-session') : null;

  function reloadForSessionChange(broadcast = false) {
    document.querySelector('main').hidden = true;
    document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    if (broadcast) sessionChannel?.postMessage('changed');
    location.reload();
  }

  const { user, token } = await request('session');
  if (sessionChannel) sessionChannel.onmessage = () => reloadForSessionChange();
  window.addEventListener('pageshow', event => { if (event.persisted) reloadForSessionChange(); });
  if (!user) {
    mountSignIn(request, reloadForSessionChange, offline);
    return null;
  }

  async function verifySession() {
    const session = await request('session');
    if (session.token !== token) reloadForSessionChange();
  }

  async function privateApi(path, options) {
    try {
      return await request(path, { ...options, token });
    } catch (error) {
      if (error.status === 401) reloadForSessionChange();
      if (error.status === 403) await verifySession().catch(() => {});
      throw error;
    }
  }

  let studio = await privateApi('studio');
  let pending = Promise.resolve();
  function updateStudio(path, options) {
    const update = pending.then(async () => {
      studio = await privateApi(path, options);
      return studio;
    });
    pending = update.catch(() => {});
    return update;
  }

  account = {
    user,
    offline,
    getStudio: () => studio,
    refresh: () => updateStudio('studio'),
    fitting: (action, data, customerId) => updateStudio('fitting', { method: 'POST', body: { action, data, customerId } }),
    addRequest: request => updateStudio('requests', { method: 'POST', body: { request } }),
    removeRequest: id => updateStudio(id ? `requests/${encodeURIComponent(id)}` : 'requests', { method: 'DELETE', body: {} }),
    saveQuote: quote => updateStudio('quotes', { method: 'POST', body: { quote } }),
    removeQuote: (id, revision) => updateStudio(`quotes/${encodeURIComponent(id)}`, { method: 'DELETE', body: { revision } }),
    loadWardrobe: () => privateApi('wardrobe'),
    writeWardrobe: (collection, operation, records) => privateApi(`wardrobe/${collection}`, { method: 'POST', body: { operation, records } }),
  };

  window.addEventListener('focus', () => { verifySession().catch(() => {}); });
  const signOut = lookup('sign-out');
  signOut.addEventListener('click', async () => {
    signOut.disabled = true;
    try {
      await privateApi('logout', { method: 'POST', body: {} });
      reloadForSessionChange(true);
    } catch (error) {
      const notice = lookup('toast');
      notice.textContent = error.message;
      notice.style.display = 'block';
      signOut.disabled = false;
    }
  });

  return account;
}
