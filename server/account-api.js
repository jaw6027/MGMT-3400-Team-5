import { createHash, randomBytes, randomUUID, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { applyFittingAction } from '../src/fitting-workflow.js';
import { openAccountStore } from './account-store.js';
import { buildRequest, fail, object, quoteRecord, requestInUse, text, validId } from './studio-records.js';
import { createWardrobeStore } from './wardrobe.js';

const deriveKey = promisify(scrypt);
const scryptOptions = { N: 65536, r: 8, p: 1, maxmem: 96 * 1024 * 1024 };
const cookieName = 'cnd_session';
const hour = 60 * 60 * 1000;
const userLifetime = { customer: 7 * 24 * hour, employee: 12 * hour };
const studioLimit = 128 * 1024;
const wardrobeLimit = 25 * 1024 * 1024;
const employee = { id: 'employee', role: 'employee', name: 'Employee' };
const hash = input => createHash('sha256').update(input).digest('base64url');
const sessionProof = token => hash(`cnd-session-proof:${token}`);
const randomToken = () => randomBytes(32).toString('base64url');
const unknownAccountHash = `${randomToken()}.${randomToken()}`;

function safeEqual(left, right) {
  const first = Buffer.from(left);
  const second = Buffer.from(right);
  return first.length === second.length && timingSafeEqual(first, second);
}

function goodPassword(password) {
  return typeof password === 'string' && password.length >= 12 && Buffer.byteLength(password) <= 128;
}

async function passwordHash(password) {
  const salt = randomToken();
  const key = await deriveKey(password, salt, 32, scryptOptions);
  return `${salt}.${key.toString('base64url')}`;
}

async function correctPassword(password, stored) {
  const [salt, expected] = stored.split('.');
  const key = await deriveKey(password, salt, 32, scryptOptions);
  return safeEqual(key.toString('base64url'), expected);
}

function configureEmployee(store, password) {
  const salt = store.transaction(() => {
    const existing = store.setting('employee_salt');
    if (existing) return existing;
    const generated = randomToken();
    store.setSetting('employee_salt', generated);
    return generated;
  });
  const key = goodPassword(password) ? scryptSync(password, salt, 32, scryptOptions).toString('base64url') : null;
  const version = key ? hash(key) : 'disabled';
  store.transaction(() => {
    if (store.setting('employee_version') !== version) {
      store.removeEmployeeSessions();
      store.setSetting('employee_version', version);
    }
  });
  return { salt, key, version };
}

function requestToken(request) {
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const value = part.trim();
    if (!value.startsWith(`${cookieName}=`)) continue;
    const token = value.slice(cookieName.length + 1);
    return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
  }
  return null;
}

function sendJson(response, status, data) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(JSON.stringify(data));
}

async function readJson(request, limit = studioLimit, allowEmpty = false) {
  if (Number(request.headers['content-length']) > limit) {
    request.resume();
    fail(413, 'This submission is too large.');
  }
  const type = request.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
  if (type !== 'application/json') {
    if (allowEmpty && !request.headers['transfer-encoding'] && !Number(request.headers['content-length'])) return {};
    request.resume();
    fail(415, 'Send this submission as JSON.');
  }

  const chunks = [];
  let received = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    received += chunk.length;
    if (received > limit) {
      request.resume();
      fail(413, 'This submission is too large.');
    }
    chunks.push(chunk);
  }
  if (!received && allowEmpty) return {};

  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks, received).toString('utf8'));
  } catch {
    fail(400, 'Send a valid JSON record.');
  }
  return object(parsed);
}

function originOf(value) {
  try {
    const url = new URL(value);
    if (['http:', 'https:'].includes(url.protocol) && url.origin === value) return url;
  } catch {
    // A request without an HTTP origin cannot submit changes.
  }
  return null;
}

function loginEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

const own = (records, id) => records.filter(record => record.customerId === id);
const customer = (state, id) => state.customers.find(record => record.id === id);
const visibleRequests = requests => requests.map(({ requestNonce, ...record }) => record);

function studioSnapshot(studio, session) {
  const { state, requests, quotes } = studio;
  const now = Date.now();
  const busy = state.appointments.filter(appointment => appointment.status === 'booked' && Date.parse(appointment.end) > now)
    .map(({ tailor, start, end }) => ({ tailor, start, end }));
  if (session.role === 'employee') {
    const profile = { id: employee.id, customerId: employee.id, name: employee.name, email: '', phone: '' };
    return { state, profile, requests: visibleRequests(requests), quotes, busy };
  }

  const id = session.account_id;
  const profile = customer(state, id);
  const orders = own(state.orders, id).map(({ followUp, ...customerOrder }) => customerOrder);
  return {
    state: {
      version: state.version,
      customers: [profile],
      appointments: own(state.appointments, id),
      proposals: own(state.proposals, id),
      orders,
      measurements: own(state.measurements, id),
      questions: own(state.questions, id),
    },
    profile,
    requests: visibleRequests(own(requests, id)),
    quotes: [],
    busy,
  };
}

function authenticationLimits() {
  const attempts = new Map();
  let nextCleanup = 0;
  let pending = 0;

  function consume(key, limit) {
    const now = Date.now();
    if (now >= nextCleanup) {
      for (const [id, attempt] of attempts) if (attempt.until <= now) attempts.delete(id);
      nextCleanup = now + 60_000;
    }
    let attempt = attempts.get(key);
    if (!attempt || attempt.until <= now) {
      if (attempts.size >= 10_000) fail(429, 'Sign-in is busy. Try again in a moment.');
      attempt = { count: 0, until: now + 15 * 60_000 };
      attempts.set(key, attempt);
    }
    if (attempt.count >= limit) fail(429, 'Too many attempts. Wait a few minutes and try again.');
    attempt.count++;
  }

  return async (request, type, credential, work) => {
    const address = request.socket.remoteAddress ?? 'unknown';
    consume(`auth:${address}`, 60);
    const key = `${type}:${address}:${credential}`;
    consume(key, 10);
    if (type === 'employee') consume('employee', 40);
    if (pending >= 4) fail(429, 'Sign-in is busy. Try again in a moment.');
    pending++;
    try {
      const result = await work();
      attempts.delete(key);
      if (type === 'employee') attempts.delete('employee');
      return result;
    } finally {
      pending--;
    }
  };
}

export function createAccountApi({
  databasePath = process.env.CND_DATABASE || '.data/craftndetail.sqlite',
  employeePassword = process.env.CND_EMPLOYEE_PASSWORD,
  origin = process.env.CND_ORIGIN,
  secureCookies = process.env.CND_SECURE_COOKIES === '1',
} = {}) {
  if (origin && !originOf(origin)) throw new Error('CND_ORIGIN must be an HTTP or HTTPS origin with no path.');
  const store = openAccountStore(databasePath);
  const workforce = configureEmployee(store, employeePassword);
  const wardrobe = createWardrobeStore(store.database);
  const authenticate = authenticationLimits();

  function validateOrigin(request) {
    const from = originOf(request.headers.origin);
    const needsTls = secureCookies || request.socket.encrypted;
    const sameOrigin = origin ? from?.origin === origin : from?.host === request.headers.host;
    if (!from || !sameOrigin || (needsTls && from.protocol !== 'https:')) {
      fail(403, 'Open CraftNDetail at its configured address to continue.');
    }
  }

  function cookie(response, request, token, lifetime) {
    const secure = secureCookies || request.socket.encrypted || originOf(origin ?? request.headers.origin)?.protocol === 'https:';
    response.setHeader('Set-Cookie', `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${lifetime / 1000}${secure ? '; Secure' : ''}`);
  }

  function sessionFor(request, token = requestToken(request)) {
    if (!token) return null;
    const session = store.findSession(hash(token));
    if (session?.role === 'employee' && (!workforce.key || session.employee_version !== workforce.version ||
        workforce.version !== store.setting('employee_version'))) return null;
    return session ?? null;
  }

  function requireSession(request) {
    const token = requestToken(request);
    const session = sessionFor(request, token);
    if (!session) fail(401, 'Sign in to continue.');
    const proof = request.headers['x-cnd-csrf'];
    if (typeof proof !== 'string' || !safeEqual(proof, sessionProof(token))) {
      fail(403, 'Your session has changed. Reload the page to continue.');
    }
    return session;
  }

  function sessionDetails(request) {
    const token = requestToken(request);
    const session = sessionFor(request, token);
    if (!session) return { user: null, token: null };
    if (session.role === 'employee') return { user: employee, token: sessionProof(token) };
    const account = store.accountById(session.account_id);
    const profile = customer(store.loadStudio().state, session.account_id);
    if (!account || !profile) return { user: null, token: null };
    return {
      user: { id: account.id, role: 'customer', name: profile.name, email: account.email },
      token: sessionProof(token),
    };
  }

  function signIn(request, response, user, status = 200) {
    const token = randomToken();
    const oldToken = requestToken(request);
    const lifetime = userLifetime[user.role];
    store.transaction(() => {
      if (user.role === 'employee' && workforce.version !== store.setting('employee_version')) {
        fail(503, 'Employee access has been reconfigured. Try again later.');
      }
      if (oldToken) store.removeSession(hash(oldToken));
      store.addSession(hash(token), user, Date.now() + lifetime, user.role === 'employee' ? workforce.version : null);
    });
    cookie(response, request, token, lifetime);
    sendJson(response, status, { user, token: sessionProof(token) });
  }

  function requireRole(session, role) {
    if (session.role !== role) fail(403, role === 'employee' ? 'Employee access is required.' : 'Customer access is required.');
  }

  function selectedCustomer(studio, session, selected) {
    if (session.role === 'customer' && selected !== undefined && selected !== session.account_id) {
      fail(403, 'You can only manage your own records.');
    }
    const id = session.role === 'customer' ? session.account_id : selected;
    const profile = customer(studio.state, id);
    if (!profile) fail(404, 'Choose an existing customer.');
    return profile;
  }

  function recordAction(callback) {
    try {
      return callback();
    } catch (error) {
      if (error.status || error.code?.startsWith('ERR_SQLITE')) throw error;
      if (error instanceof TypeError || error instanceof RangeError) fail(400, 'Enter valid record details.');
      fail(400, error.message);
    }
  }

  const middleware = async (request, response, next) => {
    const url = URL.parse(request.url, 'http://localhost');
    if (!url) return sendJson(response, 400, { error: 'The request path is invalid.' });
    const path = url.pathname;
    if (path !== '/api' && !path.startsWith('/api/')) return next();
    const method = request.method;

    try {
      if (method !== 'GET') validateOrigin(request);
      if (method === 'GET' && path === '/api/session') {
        return sendJson(response, 200, sessionDetails(request));
      }

      if (method === 'POST' && ['/api/register', '/api/login', '/api/employee-login'].includes(path)) {
        const { email: rawEmail, name: rawName, password } = await readJson(request, 4096);
        const email = loginEmail(rawEmail);
        if (path === '/api/register') {
          const name = text(rawName, 80, 'name', true);
          if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.');
          if (!goodPassword(password)) fail(400, 'Use at least 12 characters and no more than 128 bytes for your password.');
          const user = await authenticate(request, 'register', email, async () => {
            const hashed = await passwordHash(password);
            return store.updateStudio(studio => {
              if (store.accountByEmail(email)) fail(409, 'An account already exists for this email. Sign in instead.');
              const id = randomUUID();
              store.addAccount(id, email, hashed);
              studio.state.customers.push({ id, customerId: id, name, email, phone: '' });
              return { id, role: 'customer', name, email };
            });
          });
          return signIn(request, response, user, 201);
        }

        if (path === '/api/employee-login') {
          if (!workforce.key) fail(503, 'Employee sign-in needs a shared password with at least 12 characters and at most 128 bytes.');
          if (!goodPassword(password)) fail(401, 'The shared employee password is incorrect.');
          await authenticate(request, 'employee', employee.id, async () => {
            const candidate = await deriveKey(password, workforce.salt, 32, scryptOptions);
            if (!safeEqual(candidate.toString('base64url'), workforce.key)) fail(401, 'The shared employee password is incorrect.');
          });
          return signIn(request, response, employee);
        }

        if (!email || email.length > 120 || !goodPassword(password)) fail(401, 'The email or password is incorrect.');
        const user = await authenticate(request, 'login', email, async () => {
          const account = store.accountByEmail(email);
          const matches = await correctPassword(password, account?.password_hash ?? unknownAccountHash);
          if (!account || !matches) fail(401, 'The email or password is incorrect.');
          const profile = customer(store.loadStudio().state, account.id);
          return { id: account.id, role: 'customer', name: profile.name, email: account.email };
        });
        return signIn(request, response, user);
      }

      const session = requireSession(request);
      if (method === 'POST' && path === '/api/logout') {
        store.removeSession(hash(requestToken(request)));
        cookie(response, request, '', 0);
        return sendJson(response, 200, { user: null, token: null });
      }
      if (method === 'GET' && path === '/api/studio') {
        return sendJson(response, 200, studioSnapshot(store.loadStudio(), session));
      }
      if (method === 'GET' && path === '/api/wardrobe') {
        requireRole(session, 'customer');
        return sendJson(response, 200, wardrobe.read(session.account_id));
      }
      if (method === 'POST' && ['/api/wardrobe/items', '/api/wardrobe/outfits'].includes(path)) {
        requireRole(session, 'customer');
        const body = await readJson(request, wardrobeLimit);
        requireSession(request);
        recordAction(() => wardrobe.write(session.account_id, path.split('/').pop(), body));
        return sendJson(response, 200, wardrobe.read(session.account_id));
      }

      if (method === 'POST' && path === '/api/fitting') {
        const body = await readJson(request);
        const data = object(body.data);
        const snapshot = store.updateStudio(studio => {
          requireSession(request);
          const profile = selectedCustomer(studio, session, body.customerId);
          recordAction(() => applyFittingAction({ ...studio, profile, role: session.role, customerId: profile.id, action: body.action, data }));
          return studioSnapshot(studio, session);
        });
        return sendJson(response, 200, snapshot);
      }

      if (method === 'POST' && path === '/api/requests') {
        requireRole(session, 'customer');
        const { request: input } = await readJson(request);
        const result = store.updateStudio(studio => {
          requireSession(request);
          const profile = selectedCustomer(studio, session);
          const requestNonce = validId(input?.id) ? input.id : null;
          const previous = requestNonce && studio.requests.find(record =>
            record.customerId === profile.id && record.requestNonce === requestNonce);
          if (previous) return { ...studioSnapshot(studio, session), requestId: previous.id };
          const record = buildRequest(input, profile);
          if (requestNonce) record.requestNonce = requestNonce;
          studio.requests.unshift(record);
          return { ...studioSnapshot(studio, session), requestId: record.id };
        });
        return sendJson(response, 201, result);
      }

      if (method === 'DELETE' && (path === '/api/requests' || path.startsWith('/api/requests/'))) {
        requireRole(session, 'customer');
        const id = path === '/api/requests' ? null : path.slice('/api/requests/'.length);
        const result = store.updateStudio(studio => {
          requireSession(request);
          const candidates = own(studio.requests, session.account_id).filter(record => id === null || record.id === id);
          if (id !== null && !candidates.length) fail(404, 'That request is unavailable.');
          const inUse = candidates.filter(record => requestInUse(studio.state, record.id));
          if (id !== null && inUse.length) fail(409, 'This request is linked to fitting records. Keep it for the order and measurement history.');
          const removed = new Set(candidates.filter(record => !inUse.includes(record)).map(record => record.id));
          studio.requests = studio.requests.filter(record => !removed.has(record.id));
          studio.state.proposals = studio.state.proposals.filter(record => !removed.has(record.requestId));
          return { ...studioSnapshot(studio, session), linkedRequestsKept: inUse.length };
        });
        return sendJson(response, 200, result);
      }

      if (method === 'POST' && path === '/api/quotes') {
        requireRole(session, 'employee');
        const { quote } = await readJson(request);
        const result = store.updateStudio(studio => {
          requireSession(request);
          const record = quoteRecord(quote, studio.quotes.find(item => item.id === quote?.id));
          studio.quotes = [record, ...studio.quotes.filter(item => item.id !== record.id)];
          return studioSnapshot(studio, session);
        });
        return sendJson(response, 200, result);
      }

      if (method === 'DELETE' && path.startsWith('/api/quotes/')) {
        requireRole(session, 'employee');
        const id = path.slice('/api/quotes/'.length);
        const { revision } = await readJson(request, 4096, true);
        const result = store.updateStudio(studio => {
          requireSession(request);
          const record = validId(id) && studio.quotes.find(item => item.id === id);
          if (!record) fail(404, 'That quote is unavailable.');
          if (record.revision !== revision) fail(409, 'This quote changed. Reopen it before deleting.');
          studio.quotes = studio.quotes.filter(item => item.id !== id);
          return studioSnapshot(studio, session);
        });
        return sendJson(response, 200, result);
      }

      fail(404, 'This account action is unavailable.');
    } catch (error) {
      if (response.destroyed) return;
      sendJson(response, error.status ?? 500, { error: error.status ? error.message : 'CraftNDetail could not complete this request.' });
    }
  };

  middleware.close = store.close;
  return middleware;
}
