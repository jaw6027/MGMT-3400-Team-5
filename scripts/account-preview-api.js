import { applyFittingAction } from '../src/fitting-workflow.js';
import { appointmentSlots, appointmentTailors, studioDate, studioDates } from '../src/appointment-times.js';
import { buildRequest, fail, object, quoteRecord, requestInUse, text, validId } from '../server/studio-records.js';

// The standalone preview exporter is the only caller. These accounts simulate sign-in using fictional data.
export const previewPassword = 'craftndetail-preview';
export const previewCustomers = ['morgan@example.test', 'riley@example.test'];
const prefix = 'craftndetail-fictional-preview-v1:';
const employee = { id: 'employee', role: 'employee', name: 'Employee' };
const uuid = () => globalThis.crypto.randomUUID();

function exampleStudio() {
  const customers = [
    { id: 'preview-morgan', customerId: 'preview-morgan', name: 'Morgan Ellis', email: previewCustomers[0], phone: '555-0101' },
    { id: 'preview-riley', customerId: 'preview-riley', name: 'Riley Chen', email: previewCustomers[1], phone: '' },
  ];
  const document = {
    accounts: customers.map(({ id, email }) => ({ id, email, example: true })),
    state: { version: 1, customers, appointments: [], proposals: [], orders: [], measurements: [], questions: [] },
    requests: [buildRequest({ kind: 'catalog', garment: 'Green linen skirt', notes: 'Shorten the hem for everyday wear.' }, customers[0])],
    quotes: [],
  };
  const profile = customers[0];
  const jobId = `request:${document.requests[0].id}`;
  const common = { state: document.state, requests: document.requests, profile, quotes: [], role: 'customer', customerId: profile.id };
  applyFittingAction({
    ...common,
    action: 'appointment',
    data: { type: 'initial', date: studioDates()[0], time: appointmentSlots[0], tailor: appointmentTailors[0], jobId, description: 'Pin the hem on my green skirt.' },
  });
  applyFittingAction({
    ...common,
    action: 'measurements',
    data: { jobId, garment: 'skirt', valuesCm: { waist: 73.66, hips: 99.06 }, date: studioDate(Date.now()), by: profile.name, source: 'home', permission: 'yes' },
  });
  return document;
}

function getStorage() {
  for (const storageName of ['localStorage', 'sessionStorage']) {
    try {
      const storage = window[storageName];
      if (storage.getItem(`${prefix}studio`) !== null) return storage;
      storage.setItem(`${prefix}available`, '1');
      storage.removeItem(`${prefix}available`);
      return storage;
    } catch {
      // File previews can be opened in browsers with different storage restrictions.
    }
  }
  fail(503, 'Open this preview in a browser that allows local storage for the file.');
}

function read(storage, key, fallback) {
  const value = storage.getItem(prefix + key);
  return value === null ? fallback : JSON.parse(value);
}

function save(storage, key, value) {
  try {
    storage.setItem(prefix + key, JSON.stringify(value));
  } catch {
    fail(400, 'The preview browser storage is full or unavailable. Remove a preview photo or record and try again.');
  }
}

function readStudio(storage) {
  const existing = read(storage, 'studio', null);
  if (existing) return existing;
  const document = exampleStudio();
  save(storage, 'studio', document);
  return document;
}

async function passwordProof(password, salt) {
  const bytes = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

function loginEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function isPreviewEmail(email) {
  return /^[^\s@]+@(?:[^\s@.]+\.)*(?:example\.(?:com|org|net|test)|[^\s@.]+\.(?:example|test))$/.test(email);
}

function passphrase(value) {
  return typeof value === 'string' && value.length >= 12 && new TextEncoder().encode(value).length <= 128;
}

function own(records, id) {
  return records.filter(record => record.customerId === id);
}

function person(document, id) {
  return document.state.customers.find(customer => customer.id === id);
}

function sessionUser(document, id) {
  if (id === employee.id) return employee;
  const customer = person(document, id);
  const account = document.accounts.find(record => record.id === id);
  return customer && account ? { id, role: 'customer', name: customer.name, email: account.email } : null;
}

function snapshot(document, user) {
  const { state, requests, quotes } = document;
  const busy = state.appointments
    .filter(({ status, end }) => status === 'booked' && Date.parse(end) > Date.now())
    .map(({ tailor, start, end }) => ({ tailor, start, end }));
  const visible = rows => rows.map(({ nonce, ...record }) => record);
  if (user.role === 'employee') {
    const profile = { id: user.id, customerId: user.id, name: user.name, email: '', phone: '' };
    return { state, profile, requests: visible(requests), quotes, busy };
  }
  const profile = person(document, user.id);
  return {
    state: {
      version: 1, customers: [profile], appointments: own(state.appointments, user.id),
      proposals: own(state.proposals, user.id), orders: own(state.orders, user.id).map(({ followUp, ...order }) => order),
      measurements: own(state.measurements, user.id), questions: own(state.questions, user.id),
    },
    profile, requests: visible(own(requests, user.id)), quotes: [], busy,
  };
}

function requireRole(user, role) {
  if (user.role !== role) fail(403, role === 'employee' ? 'Employee access is required.' : 'Customer access is required.');
}

function signIn(storage, document, id) {
  const token = uuid();
  save(storage, 'session', { id, token });
  return { user: sessionUser(document, id), token };
}

function fittingRequest(document, user, input) {
  if (user.role === 'customer' && input.customerId !== undefined && user.id !== input.customerId) {
    fail(403, 'You can only manage your own preview records.');
  }
  const profile = person(document, user.role === 'employee' ? input.customerId : user.id);
  if (!profile) fail(404, 'Choose an existing preview customer.');
  applyFittingAction({
    ...document, profile, role: user.role, customerId: profile.id, action: input.action, data: object(input.data),
  });
}

function wardrobeChange(wardrobe, collection, { operation, records }) {
  if (!['items', 'outfits'].includes(collection) || !['put', 'delete'].includes(operation) || !Array.isArray(records)) {
    fail(400, 'Choose valid wardrobe records.');
  }
  const updated = new Map(wardrobe[collection].map(record => [record.id, record]));
  for (const input of records) {
    const id = operation === 'put' ? object(input).id : input;
    if (!validId(id)) fail(400, 'Choose a valid wardrobe record.');
    if (operation === 'delete') {
      updated.delete(id);
      continue;
    }
    if (collection === 'items') {
      if (typeof input.image !== 'string' || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(input.image)) {
        fail(400, 'Choose a preview clothing photo.');
      }
      if (!['top', 'bottom', 'shoes'].includes(input.category)) fail(400, 'Choose a clothing type.');
    } else if (Object.values(object(input.slots)).some(itemId => itemId && !wardrobe.items.some(item => item.id === itemId))) {
      fail(400, 'Choose pieces already in this preview wardrobe.');
    }
    updated.set(id, input);
  }
  wardrobe[collection] = [...updated.values()];
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

async function handlePreviewRequest(path, method, input, headers, storage) {
  let document = readStudio(storage);
  const session = read(storage, 'session', null);
  const user = session && sessionUser(document, session.id);

  if (method === 'GET' && path === '/api/session') return json({ user, token: user ? session.token : null });
  if (method === 'POST' && path === '/api/employee-login') {
    if (input.password !== previewPassword) fail(401, 'The shared preview password is incorrect.');
    return json(signIn(storage, document, employee.id));
  }
  if (method === 'POST' && path === '/api/register') {
    const email = loginEmail(input.email);
    if (email.length > 120 || !isPreviewEmail(email)) fail(400, 'Use a fictional email such as customer@example.test.');
    if (!passphrase(input.password)) fail(400, 'Choose a preview-only password between 12 characters and 128 bytes.');
    const name = text(input.name, 80, 'fictional customer name', true);
    const salt = uuid();
    const proof = await passwordProof(input.password, salt);
    document = readStudio(storage);
    if (document.accounts.some(account => account.email === email)) fail(409, 'A preview account exists for this email. Sign in instead.');
    const id = uuid();
    document.accounts.push({ id, email, salt, proof });
    document.state.customers.push({ id, customerId: id, name, email, phone: '' });
    save(storage, 'studio', document);
    return json(signIn(storage, document, id), 201);
  }
  if (method === 'POST' && path === '/api/login') {
    const account = document.accounts.find(record => record.email === loginEmail(input.email));
    const matches = account && passphrase(input.password) &&
      (account.example ? input.password === previewPassword : await passwordProof(input.password, account.salt) === account.proof);
    if (!matches) fail(401, 'The preview email or password is incorrect.');
    return json(signIn(storage, document, account.id));
  }

  if (!user) fail(401, 'Sign in to try the preview.');
  if (headers.get('x-cnd-csrf') !== session.token) fail(403, 'Your preview session changed. Reload to continue.');
  if (method === 'POST' && path === '/api/logout') {
    storage.removeItem(prefix + 'session');
    return json({ user: null, token: null });
  }
  if (method === 'GET' && path === '/api/studio') return json(snapshot(document, user));
  if (path.startsWith('/api/wardrobe')) {
    requireRole(user, 'customer');
    const key = `wardrobe:${user.id}`;
    const wardrobe = read(storage, key, { items: [], outfits: [] });
    if (method === 'GET' && path === '/api/wardrobe') return json(wardrobe);
    if (method === 'POST') {
      wardrobeChange(wardrobe, path.slice('/api/wardrobe/'.length), input);
      save(storage, key, wardrobe);
      return json(wardrobe);
    }
    fail(404, 'This wardrobe action is unavailable.');
  }

  const result = {};
  let status = 200;
  if (method === 'POST' && path === '/api/fitting') {
    fittingRequest(document, user, input);
  } else if (method === 'POST' && path === '/api/requests') {
    requireRole(user, 'customer');
    const nonce = validId(input.request?.id) ? input.request.id : null;
    const previous = nonce && own(document.requests, user.id).find(record => record.nonce === nonce);
    if (previous) return json({ ...snapshot(document, user), requestId: previous.id }, 201);
    const record = buildRequest(input.request, person(document, user.id));
    document.requests.unshift({ ...record, nonce });
    result.requestId = record.id;
    status = 201;
  } else if (method === 'DELETE' && (path === '/api/requests' || path.startsWith('/api/requests/'))) {
    requireRole(user, 'customer');
    const id = path === '/api/requests' ? null : path.slice('/api/requests/'.length);
    const candidates = own(document.requests, user.id).filter(record => id === null || record.id === id);
    if (id !== null && !candidates.length) fail(404, 'That request is unavailable.');
    const removable = new Set(candidates.filter(record => !requestInUse(document.state, record.id)).map(record => record.id));
    if (id !== null && !removable.has(id)) fail(409, 'This request is linked to fitting records. Keep it for the order and measurement history.');
    document.requests = document.requests.filter(record => !removable.has(record.id));
    document.state.proposals = document.state.proposals.filter(record => !removable.has(record.requestId));
    result.linkedRequestsKept = candidates.length - removable.size;
  } else if (method === 'POST' && path === '/api/quotes') {
    requireRole(user, 'employee');
    const quote = quoteRecord(input.quote, document.quotes.find(record => record.id === input.quote?.id));
    document.quotes = [quote, ...document.quotes.filter(record => record.id !== quote.id)];
  } else if (method === 'DELETE' && path.startsWith('/api/quotes/')) {
    requireRole(user, 'employee');
    const id = path.slice('/api/quotes/'.length);
    const quote = document.quotes.find(record => record.id === id);
    if (!quote) fail(404, 'That quote is unavailable.');
    if (quote.revision !== input.revision) fail(409, 'This quote changed. Reopen it before deleting.');
    document.quotes = document.quotes.filter(record => record.id !== id);
  } else {
    fail(404, 'This preview action is unavailable.');
  }

  save(storage, 'studio', document);
  return json({ ...snapshot(document, user), ...result }, status);
}

export function installPreviewApi() {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (resource, options = {}) => {
    const request = resource instanceof Request ? resource : null;
    const page = new URL(location.href);
    const url = new URL(request?.url ?? resource, page);
    if (url.protocol !== page.protocol || url.origin !== page.origin || !url.pathname.startsWith('/api/')) {
      return nativeFetch(resource, options);
    }
    try {
      const body = options.body ?? (request?.body ? await request.clone().text() : '');
      const input = body ? object(JSON.parse(body)) : {};
      const headers = new Headers(options.headers ?? request?.headers);
      const method = (options.method ?? request?.method ?? 'GET').toUpperCase();
      return await handlePreviewRequest(url.pathname, method, input, headers, getStorage());
    } catch (error) {
      return json({ error: error instanceof SyntaxError ? 'Enter valid preview details.' : error.message }, error.status ?? 400);
    }
  };
}
