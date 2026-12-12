import { applyFittingAction } from './fitting-workflow.js';
import { createOfflineSeed, demoCustomers, offlineStaffPassword } from './offline-seed.js';
import { buildRequest, fail, object, quoteRecord, requestInUse, text, validId } from '../server/studio-records.js';

const employee = { id: 'employee', role: 'employee', name: 'Employee' };
const sessionKey = 'craftndetail-offline-session';
const studioKey = 'current';
const emptySession = { user: null, token: null };
const categories = ['top', 'bottom', 'shoes'];
const activities = ['Everyday', 'Lounge', 'Athletic', 'Work'];
const placementBounds = { topScale: [60, 150], topY: [-40, 40], bottomScale: [60, 150], bottomY: [-40, 40] };

function openDatabase() {
  return new Promise((resolve, reject) => {
    const unavailable = () => new Error('The offline demo needs browser storage. Allow storage for this file and reopen it.');
    let request;
    try {
      request = indexedDB.open('craftndetail-offline-accounts', 1);
    } catch {
      reject(unavailable());
      return;
    }
    request.onupgradeneeded = ({ oldVersion }) => {
      // Future migrations can run here and update existing records in place.
      if (oldVersion !== 0) return;
      const { studio, wardrobes } = createOfflineSeed();
      request.result.createObjectStore('studio').add(studio, studioKey);
      const store = request.result.createObjectStore('wardrobes');
      for (const [id, wardrobe] of Object.entries(wardrobes)) store.add(wardrobe, id);
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => reject(unavailable());
    request.onblocked = () => reject(new Error('Close other tabs with this demo and reopen the file to update its storage.'));
  });
}

function withRecord(database, collection, key, mode, action) {
  return new Promise((resolve, reject) => {
    let result, failure;
    const transaction = database.transaction(collection, mode);
    const store = transaction.objectStore(collection);
    const request = store.get(key);
    request.onsuccess = () => {
      try {
        const record = request.result;
        if (record === undefined) fail(404, 'That demo record is unavailable.');
        result = action(record);
        if (mode === 'readwrite') store.put(record, key);
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(failure || new Error('Browser storage is full or unavailable. Try again after freeing some space.'));
  });
}

const own = (records, id) => records.filter(record => record.customerId === id);
const customer = (studio, id) => studio.state.customers.find(profile => profile.id === id);

function storedSession() {
  let raw;
  try {
    raw = sessionStorage.getItem(sessionKey);
  } catch {
    fail(503, 'The offline demo needs browser storage for sign-in. Allow storage for this file and reopen it.');
  }
  try {
    const session = JSON.parse(raw);
    const validAccount = session?.id === employee.id || demoCustomers.some(account => account.id === session?.id);
    return validAccount && typeof session.token === 'string' ? session : null;
  } catch {
    return null;
  }
}

function requireSession(token) {
  const session = storedSession();
  if (!session) fail(401, 'Sign in to use the classroom demo.');
  if (session.token !== token) fail(403, 'Your demo session changed. Reload the file to continue.');
  return { id: session.id, role: session.id === employee.id ? 'employee' : 'customer' };
}

function saveSession(session) {
  try {
    if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session));
    else sessionStorage.removeItem(sessionKey);
  } catch {
    fail(503, 'Browser storage for the offline session is unavailable. Allow storage and try again.');
  }
}

function sessionDetails(studio, session) {
  if (!session) return emptySession;
  if (session.id === employee.id) return { user: employee, token: session.token };
  const account = demoCustomers.find(({ id }) => id === session.id);
  const profile = customer(studio, session.id);
  if (!account || !profile) return emptySession;
  const { id, email } = account;
  return { user: { id, email, role: 'customer', name: profile.name }, token: session.token };
}

function studioSnapshot(studio, user) {
  const { state, requests, quotes } = studio;
  const now = Date.now();
  const busy = state.appointments.filter(appointment => appointment.status === 'booked' && Date.parse(appointment.end) > now)
    .map(({ tailor, start, end }) => ({ tailor, start, end }));
  const visible = records => records.map(({ nonce, ...record }) => record);
  if (user.role === 'employee') {
    const profile = { id: employee.id, customerId: employee.id, name: employee.name, email: '', phone: '' };
    return { state, profile, requests: visible(requests), quotes, busy };
  }

  const { id } = user;
  const profile = customer(studio, id);
  return {
    state: {
      version: state.version,
      customers: [profile],
      appointments: own(state.appointments, id),
      proposals: own(state.proposals, id),
      orders: own(state.orders, id).map(({ followUp, ...order }) => order),
      measurements: own(state.measurements, id),
      questions: own(state.questions, id),
    },
    profile,
    requests: visible(own(requests, id)),
    quotes: [],
    busy,
  };
}

function requireRole(user, role) {
  if (user.role !== role) fail(403, role === 'employee' ? 'Employee access is required.' : 'Customer access is required.');
}

function changeFitting(studio, user, { customerId, action, data }) {
  if (user.role === 'customer' && customerId !== undefined && customerId !== user.id) {
    fail(403, 'You can only manage your own records.');
  }
  const profile = customer(studio, user.role === 'employee' ? customerId : user.id);
  if (!profile) fail(404, 'Choose an existing demo customer.');
  try {
    applyFittingAction({ ...studio, profile, role: user.role, customerId: profile.id, action, data: object(data) });
  } catch (error) {
    if (error.status) throw error;
    fail(400, error.message);
  }
}

function addRequest(studio, user, input) {
  requireRole(user, 'customer');
  const nonce = validId(input?.id) ? input.id : null;
  const previous = nonce && own(studio.requests, user.id).find(record => record.nonce === nonce);
  if (previous) return { requestId: previous.id };
  const record = buildRequest(input, customer(studio, user.id));
  studio.requests.unshift({ ...record, nonce });
  return { requestId: record.id };
}

function removeRequests(studio, user, id) {
  requireRole(user, 'customer');
  const candidates = own(studio.requests, user.id).filter(record => id === undefined || record.id === id);
  if (id !== undefined && !candidates.length) fail(404, 'That request is unavailable.');
  const removable = new Set(candidates.filter(record => !requestInUse(studio.state, record.id)).map(record => record.id));
  if (id !== undefined && !removable.has(id)) fail(409, 'This request is linked to fitting records. Keep it for the order and measurement history.');
  studio.requests = studio.requests.filter(record => !removable.has(record.id));
  studio.state.proposals = studio.state.proposals.filter(record => !removable.has(record.requestId));
  return { linkedRequestsKept: candidates.length - removable.size };
}

function saveQuote(studio, user, input) {
  requireRole(user, 'employee');
  const record = quoteRecord(input, studio.quotes.find(quote => quote.id === input?.id));
  studio.quotes = [record, ...studio.quotes.filter(quote => quote.id !== record.id)];
}

function removeQuote(studio, user, id, revision) {
  requireRole(user, 'employee');
  const record = studio.quotes.find(quote => quote.id === id);
  if (!record) fail(404, 'That quote is unavailable.');
  if (record.revision !== revision) fail(409, 'This quote changed. Reopen it before deleting.');
  studio.quotes = studio.quotes.filter(quote => quote.id !== id);
}

function wardrobeRecord(wardrobe, collection, input, previous) {
  const { id, activity } = input;
  const name = text(input.name, 255, 'wardrobe item name', true);
  if (!activities.includes(activity)) fail(400, 'Choose a wardrobe activity.');
  if (collection === 'items') {
    const { category, image } = input;
    if (!categories.includes(category)) fail(400, 'Choose a clothing type.');
    if (previous?.sample) return { id, name, activity, category, sample: true };
    if (id.startsWith('sample-') || typeof image !== 'string' || !/^data:image\/(?:png|webp);base64,[A-Za-z0-9+/]+=*$/.test(image)) {
      fail(400, 'Choose a valid PNG or WebP clothing photo.');
    }
    return { id, name, activity, category, image };
  }

  const selected = object(input.slots);
  const slots = Object.fromEntries(categories.map(category => [category, selected[category] ?? null]));
  const pieces = Object.values(slots).filter(piece => piece !== null);
  if (!pieces.length || pieces.some(piece => !wardrobe.items.some(item => item.id === piece))) {
    fail(400, 'Choose clothing already in your wardrobe.');
  }
  const placement = object(input.fit);
  const fit = Object.fromEntries(Object.entries(placementBounds).map(([key, [min, max]]) => {
    const value = placement[key];
    if (!Number.isInteger(value) || value < min || value > max) fail(400, 'Choose valid photo placement settings.');
    return [key, value];
  }));
  return { id, name, activity, slots, fit };
}

function changeWardrobe(wardrobe, collection, { operation, records }) {
  if (!['items', 'outfits'].includes(collection) || !['put', 'delete'].includes(operation) ||
      !Array.isArray(records) || !records.length || records.length > 12) {
    fail(400, 'Choose between 1 and 12 wardrobe records to save or remove.');
  }
  const updated = new Map(wardrobe[collection].map(record => [record.id, record]));
  for (const input of records) {
    const id = operation === 'put' ? object(input).id : input;
    if (!validId(id)) fail(400, 'Choose a valid wardrobe record.');
    if (operation === 'delete') updated.delete(id);
    else updated.set(id, wardrobeRecord(wardrobe, collection, input, updated.get(id)));
  }
  wardrobe[collection] = [...updated.values()];
  return wardrobe;
}

export function createOfflineTransport() {
  const databaseReady = openDatabase();
  return async (path, { method = 'GET', body = {}, token } = {}) => {
    const database = await databaseReady;
    const readStudio = action => withRecord(database, 'studio', studioKey, 'readonly', action);

    if (method === 'GET' && path === 'session') {
      const session = storedSession();
      return session ? readStudio(studio => sessionDetails(studio, session)) : emptySession;
    }
    if (method === 'POST' && ['login', 'employee-login'].includes(path)) {
      let id;
      if (path === 'employee-login') {
        if (body.password !== offlineStaffPassword) fail(401, 'The shared employee password is incorrect.');
        id = employee.id;
      } else {
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const account = demoCustomers.find(candidate => candidate.email === email);
        if (!account || account.password !== body.password) fail(401, 'The email or password is incorrect.');
        id = account.id;
      }
      const session = { id, token: crypto.randomUUID() };
      const result = await readStudio(studio => sessionDetails(studio, session));
      saveSession(session);
      return result;
    }

    const user = requireSession(token);
    if (method === 'POST' && path === 'logout') {
      saveSession(null);
      return emptySession;
    }
    if (method === 'GET' && path === 'studio') {
      return readStudio(studio => studioSnapshot(studio, requireSession(token)));
    }

    const [section, id, extra] = path.split('/');
    if (extra !== undefined) fail(404, 'This demo action is unavailable.');
    if (section === 'wardrobe') {
      requireRole(user, 'customer');
      if (method === 'GET' && id === undefined) {
        return withRecord(database, 'wardrobes', user.id, 'readonly', wardrobe => {
          requireSession(token);
          return wardrobe;
        });
      }
      if (method === 'POST' && id !== undefined) {
        return withRecord(database, 'wardrobes', user.id, 'readwrite', wardrobe => {
          requireSession(token);
          return changeWardrobe(wardrobe, id, body);
        });
      }
    }

    return withRecord(database, 'studio', studioKey, 'readwrite', studio => {
      requireSession(token);
      let result;
      if (method === 'POST' && path === 'fitting') changeFitting(studio, user, body);
      else if (method === 'POST' && path === 'requests') result = addRequest(studio, user, body.request);
      else if (method === 'DELETE' && section === 'requests') result = removeRequests(studio, user, id);
      else if (method === 'POST' && path === 'quotes') saveQuote(studio, user, body.quote);
      else if (method === 'DELETE' && section === 'quotes' && id) removeQuote(studio, user, id, body.revision);
      else fail(404, 'This demo action is unavailable.');
      return { ...studioSnapshot(studio, user), ...result };
    });
  };
}
