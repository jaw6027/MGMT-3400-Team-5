import { appointmentSlots, appointmentStart, appointmentTailors, studioDate, studioDates, studioTime } from './appointment-times.js';

const employeeActions = new Set(['proposal', 'status', 'checklist', 'resolve', 'pickup', 'cancel-order', 'question-problem', 'reply']);
const customerActions = new Set(['agree', 'approve', 'problem', 'question']);
const checkNames = ['Agreed alteration finished', 'Garment fit and movement', 'Seams and finishing'];
const checkResults = ['Not checked', 'Needs adjustment', 'Passed'];
const workStatuses = ['on going', 'ready for check up', 'complete'];
const measurements = {
  arm: 'arm length', torso: 'torso length', chest: 'chest', inseam: 'inseam', hips: 'hips', waist: 'waist',
};
const requiredMeasurements = { skirt: ['waist', 'hips'], trousers: ['waist', 'hips', 'inseam'], top: ['chest', 'arm', 'torso'], repair: [] };
const followUpDefault = 'Studio to review and plan an adjustment.';
const canceledPickup = () => ({ status: 'Awaiting pickup', date: null });

function requireRole(role, expected) {
  if (role === expected) return;
  const error = new Error(expected === 'employee' ? 'Employee access is required for this action.' : 'The customer must sign in to make this choice.');
  error.status = 403;
  throw error;
}

function enteredText(value, max, message, optional = false) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (optional && (value == null || value === '')) return '';
  if (typeof value !== 'string' || (!optional && !text) || text.length > max) throw Error(message);
  return text;
}

function validPastDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value > studioDate(new Date())) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

function stripMeasurements(record) {
  if (!record) return;
  for (const key of [...Object.keys(measurements), 'measurements', 'measurement', 'measurementId', 'measurementsCm', 'valuesCm', 'measurementDate', 'measuredBy', 'source']) {
    delete record[key];
  }
}

function scrubRequest(request) {
  stripMeasurements(request);
  stripMeasurements(request.customer);
}

function measurementProfile(profile, records) {
  stripMeasurements(profile);
  const reusable = records.findLast(record => record.permission === 'yes');
  if (reusable) profile.measurementId = reusable.id;
}

const activeOrder = order => !order.canceled && order.status !== 'complete';
const allChecksPassed = order => checkNames.every(name => order.checks[name] === 'Passed');
const hasOpenProblems = order => order.problems.some(problem => problem.state === 'open');

function closeJob(state, request, profile, order) {
  const links = [`request:${order.requestId}`, `order:${order.id}`];
  const inJob = record => record.customerId === order.customerId && links.includes(record.jobId);
  const oldCount = state.measurements.length;
  state.measurements = state.measurements.filter(record => !inJob(record) || record.permission !== 'no');
  if (request) {
    scrubRequest(request);
    if (state.measurements.length !== oldCount && request.kind === 'catalog') delete request.fit;
  }
  stripMeasurements(order);
  for (const appointment of state.appointments.filter(inJob)) {
    stripMeasurements(appointment);
    if (appointment.status === 'booked') {
      appointment.status = 'canceled';
      appointment.cancelReason = 'Job closed';
    }
  }
  measurementProfile(profile, state.measurements.filter(record => record.customerId === order.customerId));
}

function appointmentTimes(data) {
  const provided = typeof data.start === 'string' ? Date.parse(data.start) : NaN;
  const date = data.date ?? (Number.isFinite(provided) ? studioDate(new Date(provided)) : '');
  const time = data.time ?? (Number.isFinite(provided) ? studioTime(new Date(provided)) : '');
  if (!appointmentTailors.includes(data.tailor) || !appointmentSlots.includes(time) || !studioDates().includes(date)) {
    throw Error('Choose a future, available studio time.');
  }
  const start = appointmentStart(date, time);
  if (!(+start > Date.now()) || (data.start != null && provided !== +start)) {
    throw Error('Choose a future, available studio time.');
  }
  return [start, new Date(+start + 45 * 60_000)];
}

function measurementValues(garment, values) {
  if (typeof garment !== 'string' || !Object.hasOwn(requiredMeasurements, garment)) throw Error('Choose a garment or service.');
  const validAmount = value => Number.isFinite(value) && value > 0 && value <= 400;
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw Error('Enter valid measurement values.');
  for (const key of requiredMeasurements[garment]) {
    if (!Object.hasOwn(values, key) || !validAmount(values[key])) {
      throw Error(`Enter a valid ${measurements[key]} (above zero and no more than 400 cm).`);
    }
  }
  const entries = Object.entries(values);
  if (entries.some(([key]) => !Object.hasOwn(measurements, key))) throw Error('Use the six supported body measurement fields.');
  if (entries.some(([, value]) => !validAmount(value))) throw Error('All entered measurements must be above zero and no more than 400 cm.');
  return Object.fromEntries(entries);
}

function reportProblem(order, description, nextStep) {
  const id = crypto.randomUUID();
  order.problems.push({ id, description, nextStep, state: 'open', createdAt: new Date().toISOString() });
  order.status = 'on going';
  order.fitApproval = null;
  order.pickup = canceledPickup();
  order.checks['Garment fit and movement'] = 'Needs adjustment';
  return id;
}

function updateOrder({ action, data, order, request, profile, state }) {
  if (!order) throw Error('Choose an order belonging to this customer.');
  if (order.canceled) throw Error('This order is canceled.');
  if (!['problem', 'pickup'].includes(action) && order.status === 'complete') throw Error('This order is already complete.');

  switch (action) {
    case 'status': {
      if (!workStatuses.includes(data.status)) throw Error('Choose one of the three work statuses.');
      if (data.status === 'complete') {
        const blockers = [
          hasOpenProblems(order) && 'Resolve every open fit problem.',
          !allChecksPassed(order) && 'Pass every required fit check.',
          !order.fitApproval && 'Ask the customer to approve the fit.',
        ].filter(Boolean);
        if (blockers.length) throw Error(`Cannot complete: ${blockers.join(' ')}`);
        closeJob(state, request, profile, order);
      }
      order.status = data.status;
      if (data.status === 'on going') order.fitApproval = null;
      break;
    }
    case 'checklist': {
      if (!checkNames.every(name => checkResults.includes(data.results?.[name]))) throw Error('Complete each checklist choice.');
      order.followUp = enteredText(data.followUp, 1000, 'Enter a staff note up to 1,000 characters.', true);
      order.checks = Object.fromEntries(checkNames.map(name => [name, data.results[name]]));
      order.fitApproval = null;
      if (!allChecksPassed(order)) order.status = 'on going';
      break;
    }
    case 'problem': {
      const description = enteredText(data.description, 800, 'Describe what does not fit in up to 800 characters.');
      const nextStep = enteredText(data.nextStep, 500, 'Enter a next step up to 500 characters.', true) || followUpDefault;
      reportProblem(order, description, nextStep);
      break;
    }
    case 'resolve': {
      const problem = order.problems.find(record => record.id === data.problemId && record.state === 'open');
      if (!problem) throw Error('Choose an open fit problem.');
      problem.nextStep = enteredText(data.nextStep, 800, 'Record the follow-up work in up to 800 characters.');
      problem.state = 'resolved';
      problem.resolvedAt = new Date().toISOString();
      order.fitApproval = null;
      break;
    }
    case 'approve':
      if (order.status !== 'ready for check up' || hasOpenProblems(order) || !allChecksPassed(order) || data.approved !== true) {
        throw Error('Staff must mark the order ready, resolve all problems, and pass all checks before you explicitly approve the fit.');
      }
      order.fitApproval = { at: new Date().toISOString(), name: profile.name };
      break;
    case 'pickup':
      if (order.status !== 'complete' || !validPastDate(data.date)) {
        throw Error('Only a completed order can be picked up. Enter a pickup date that is not in the future.');
      }
      order.pickup = { status: 'Picked up', date: data.date };
      break;
    case 'cancel-order':
      closeJob(state, request, profile, order);
      order.canceled = true;
      order.canceledAt = new Date().toISOString();
      order.fitApproval = null;
      order.pickup = canceledPickup();
      break;
  }
}

// Call this with records inside a server transaction and a customer ID resolved by the session.
export function applyFittingAction({ state, requests, profile, quotes, role, customerId, action, data = {} }) {
  if (!['customer', 'employee'].includes(role)) throw Error('Sign in to manage fitting records.');
  if (!profile || !customerId || !data || typeof data !== 'object' || Array.isArray(data)) throw Error('Choose a customer and provide fitting details.');
  if (employeeActions.has(action)) requireRole(role, 'employee');
  if (customerActions.has(action)) requireRole(role, 'customer');

  const belongs = record => record.customerId === customerId;
  const own = (records, id) => records.find(record => record.id === id && belongs(record));
  const ownRequest = id => own(requests, id);
  const hasOrder = id => state.orders.some(order => order.requestId === id && belongs(order));
  const activeLinks = () => [
    ...requests.filter(request => belongs(request) && !hasOrder(request.id)).map(request => ({ id: `request:${request.id}`, kind: 'request' })),
    ...state.orders.filter(order => belongs(order) && activeOrder(order)).map(order => ({ id: `order:${order.id}`, kind: 'order', order })),
  ];

  switch (action) {
    case 'contact': {
      const name = enteredText(data.name, 80, 'Enter a name of up to 80 characters.');
      const email = enteredText(data.email, 120, 'Enter a valid contact email address.');
      const phone = enteredText(data.phone, 40, 'Enter a phone number up to 40 characters.', true);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error('Enter a valid contact email address.');
      const customer = state.customers.find(record => record.id === customerId);
      Object.assign(profile, { name, email, phone });
      if (customer) Object.assign(customer, { name, email, phone });
      break;
    }
    case 'appointment': {
      const jobId = data.jobId || '';
      if (!['initial', 'adjustment', 'final'].includes(data.type)) throw Error('Choose a fitting type.');
      const job = jobId && activeLinks().find(link => link.id === jobId);
      if (jobId && !job) throw Error('Choose an active request or order belonging to this customer.');
      if (data.type === 'final' && (job?.kind !== 'order' || job.order.status !== 'ready for check up')) {
        throw Error('A final fit check must belong to this customer and an order ready for customer review.');
      }
      const description = enteredText(data.description, 700, 'Describe the clothing and requested changes in up to 700 characters.');
      if (data.type === 'adjustment' && !['Bought from CraftNDetail', 'Bought from another brand'].includes(data.origin)) {
        throw Error('Choose where the garment was bought.');
      }
      const [start, end] = appointmentTimes(data);
      const previous = data.editAppointment ? own(state.appointments, data.editAppointment) : null;
      if (data.editAppointment && previous?.status !== 'booked') throw Error('That appointment cannot be rescheduled.');
      if (state.appointments.some(record => record !== previous && record.status === 'booked' && record.tailor === data.tailor &&
        +start < Date.parse(record.end) && Date.parse(record.start) < +end)) {
        const error = new Error('That time is already booked. Choose another available time.');
        error.status = 409;
        throw error;
      }
      const appointment = {
        id: previous?.id ?? crypto.randomUUID(), customerId, type: data.type, jobId, tailor: data.tailor,
        start: start.toISOString(), end: end.toISOString(), description,
        origin: data.type === 'adjustment' ? data.origin : '', status: 'booked',
      };
      if (previous) Object.assign(previous, appointment);
      else state.appointments.push(appointment);
      break;
    }
    case 'cancel-appointment': {
      const appointment = own(state.appointments, data.id);
      if (appointment?.status !== 'booked') throw Error('Choose a booked appointment.');
      appointment.status = 'canceled';
      break;
    }
    case 'measurements': {
      const active = new Set(activeLinks().map(link => link.id));
      if (!active.has(data.jobId)) throw Error('Select the active request or order these measurements are for.');
      if (!['yes', 'no'].includes(data.permission)) throw Error('Choose whether the studio can keep these measurements for future services.');
      if (!validPastDate(data.date)) throw Error('Enter a measurement date that is not in the future.');
      const by = enteredText(data.by, 100, 'Enter who took the measurements in up to 100 characters.');
      if (data.source === 'staff' || data.checked === true) requireRole(role, 'employee');
      const valuesCm = measurementValues(data.garment, data.valuesCm);
      const record = {
        id: crypto.randomUUID(), customerId, jobId: data.jobId, garment: data.garment, valuesCm, date: data.date, by,
        source: data.source === 'staff' ? 'staff' : 'home', checked: data.source === 'staff' && data.checked === true,
        permission: data.permission,
      };
      state.measurements = state.measurements.filter(item => !belongs(item) || item.jobId !== data.jobId);
      if (data.permission === 'no') {
        state.measurements = state.measurements.filter(item => !belongs(item) || item.permission !== 'yes' || active.has(item.jobId));
        for (const item of state.measurements.filter(belongs)) item.permission = 'no';
      }
      state.measurements.push(record);
      measurementProfile(profile, state.measurements.filter(belongs));
      if (data.jobId.startsWith('request:')) scrubRequest(ownRequest(data.jobId.slice('request:'.length)));
      break;
    }
    case 'proposal': {
      const request = ownRequest(data.requestId);
      if (!request || hasOrder(request.id)) throw Error('Choose an unconverted request for this customer.');
      const quote = quotes.find(item => item.id === data.quoteId && item.status === 'confirmed' && item.approvedAt && item.tailor);
      if (!Number.isFinite(quote?.values?.price) || quote.values.price < 0) throw Error('Confirm a quote with tailor approval in Service quotes first.');
      if (data.accepted !== true) throw Error('Confirm studio acceptance.');
      const garment = enteredText(data.garment, 160, 'Describe the garment in up to 160 characters.');
      const changes = enteredText(data.changes, 1000, 'Describe the offered work in up to 1,000 characters.');
      state.proposals = state.proposals.filter(item => !belongs(item) || item.requestId !== request.id);
      state.proposals.push({
        id: crypto.randomUUID(), customerId, requestId: request.id, garment, changes, studioAccepted: true, createdAt: new Date().toISOString(),
        quote: { id: quote.id, service: quote.service, price: quote.values.price, approvedAt: quote.approvedAt, tailor: quote.tailor },
      });
      break;
    }
    case 'agree': {
      const proposal = own(state.proposals, data.id);
      if (!proposal?.studioAccepted || data.agreed !== true || hasOrder(proposal.requestId) || !ownRequest(proposal.requestId)) {
        throw Error('Review the studio proposal and explicitly agree to its service and price.');
      }
      const quote = quotes.find(item => item.id === proposal.quote.id && item.status === 'confirmed' &&
        item.approvedAt === proposal.quote.approvedAt && item.values?.price === proposal.quote.price && item.service === proposal.quote.service);
      if (!quote) throw Error('The quote was changed or removed. Ask staff for a fresh proposal.');
      const order = {
        id: crypto.randomUUID(), customerId, requestId: proposal.requestId, garment: proposal.garment, changes: proposal.changes,
        quote: { ...proposal.quote }, studioAccepted: true, customerAgreement: { at: new Date().toISOString(), name: profile.name },
        status: 'on going', canceled: false, checks: Object.fromEntries(checkNames.map(name => [name, 'Not checked'])),
        problems: [], fitApproval: null, pickup: canceledPickup(),
      };
      state.orders.push(order);
      state.proposals = state.proposals.filter(item => item !== proposal);
      const requestLink = `request:${proposal.requestId}`;
      const orderLink = `order:${order.id}`;
      for (const item of [...state.measurements, ...state.appointments]) {
        if (belongs(item) && item.jobId === requestLink) item.jobId = orderLink;
      }
      for (const item of state.questions) {
        if (belongs(item) && item.link === requestLink) item.link = orderLink;
      }
      break;
    }
    case 'status':
    case 'checklist':
    case 'problem':
    case 'resolve':
    case 'approve':
    case 'pickup':
    case 'cancel-order': {
      const order = own(state.orders, data.id);
      updateOrder({ action, data, order, request: ownRequest(order?.requestId), profile, state });
      break;
    }
    case 'question': {
      const link = data.link;
      const valid = state.orders.some(item => belongs(item) && link === `order:${item.id}`) ||
        state.appointments.some(item => belongs(item) && link === `appointment:${item.id}`);
      if (!valid) throw Error('Choose an appointment or order belonging to this customer.');
      const text = enteredText(data.text, 1000, 'Enter a question in up to 1,000 characters.');
      state.questions.push({ id: crypto.randomUUID(), customerId, link, text, reply: '', nextStep: '', createdAt: new Date().toISOString() });
      break;
    }
    case 'question-problem': {
      const question = own(state.questions, data.id);
      let link = question?.link;
      if (link?.startsWith('appointment:')) link = own(state.appointments, link.slice('appointment:'.length))?.jobId;
      const order = state.orders.find(item => belongs(item) && !item.canceled && link === `order:${item.id}`);
      if (!question || !order || question.problemId) throw Error('Choose a question linked to an order that has no recorded problem for it.');
      question.problemId = reportProblem(order, question.text, question.nextStep || 'Studio to investigate the fit and plan follow-up.');
      break;
    }
    case 'reply': {
      const question = own(state.questions, data.id);
      if (!question) throw Error('Choose a question belonging to this customer.');
      const reply = enteredText(data.reply, 1000, 'Enter a reply in up to 1,000 characters.');
      const nextStep = enteredText(data.nextStep, 500, 'Enter a next step in up to 500 characters.');
      Object.assign(question, { reply, nextStep });
      break;
    }
    default:
      throw Error('That action is unavailable.');
  }
}
