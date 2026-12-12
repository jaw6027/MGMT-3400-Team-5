import { appointmentStart, appointmentTailors, studioDate, studioDates } from './appointment-times.js';
import { services } from './catalog-data.js';

// These fictional accounts are sign-in shortcuts for the downloadable classroom demo.
export const offlineStaffPassword = 'staffmgmt3400';

export const demoCustomers = [
  'Avery Threadwell',
  'Rowan Stitchley',
  'Mira Cottonbrook',
  'Ellis Seamford',
  'Nina Hemsworth',
  'Luca Linenvale',
  'Sloane Thimbleton',
  'Tessa Bobbinwood',
  'Theo Weftley',
  'Ivy Spooler',
].map((name, index) => ({
  id: `demo-customer-${index + 1}`,
  name,
  email: `customer${index + 1}@example.com`,
  password: `customer@${index + 1}`,
}));

const samplePieces = {
  'sample-top': { name: 'Cream everyday tee', category: 'top', activity: 'Everyday' },
  'sample-bottom': { name: 'Terracotta lounge trousers', category: 'bottom', activity: 'Lounge' },
  'sample-work': { name: 'Studio work shirt', category: 'top', activity: 'Work' },
  'sample-athletic': { name: 'Athletic leggings', category: 'bottom', activity: 'Athletic' },
};
const checks = ['Agreed alteration finished', 'Garment fit and movement', 'Seams and finishing'];
const tailor = appointmentTailors[0];
const day = 24 * 60 * 60_000;
const examples = [
  {
    garment: 'Charcoal work trousers',
    serviceId: 'fit-1',
    notes: 'Shorten the hems for flat shoes and keep the existing crease.',
    preserve: 'Original crease and blind-stitched finish',
    measurements: { garment: 'trousers', valuesCm: { waist: 82, hips: 101, inseam: 75 }, source: 'staff', permission: 'yes' },
    appointment: { type: 'adjustment', dayIndex: 1, time: '14:00', description: 'Charcoal work trousers: review the pinned hems while seated and walking.' },
    job: {
      status: 'on going', price: 42, materials: 3, hours: 0.6, fitting: 15,
      changes: 'Shorten each leg by three centimeters with a blind-stitched hem.',
      checks: ['Not checked', 'Needs adjustment', 'Not checked'],
      followUp: 'Leave the extra turn-up until the next fitting.',
      problem: { description: 'Right hem catches on the shoe when walking.', nextStep: 'Pin the right side again with the customer’s work shoes.' },
    },
    question: { text: 'Should I bring my usual work shoes?', reply: 'Yes, bring the pair you plan to wear with these trousers.', nextStep: 'Check both hems with those shoes at the fitting.' },
    items: ['sample-top', 'sample-bottom', 'sample-work', 'sample-athletic'],
    outfit: { name: 'Studio Monday', activity: 'Work', top: 'sample-work', bottom: 'sample-bottom' },
  },
  {
    garment: 'Navy linen blazer',
    serviceId: 'fit-5',
    notes: 'Shorten the sleeves slightly so I can wear the blazer over a light shirt.',
    preserve: 'Brass cuff buttons and sleeve lining',
    measurements: { garment: 'top', valuesCm: { chest: 96, arm: 61, torso: 46 }, source: 'home', permission: 'no' },
    appointment: { type: 'initial', dayIndex: 0, time: '11:00', description: 'Navy linen blazer: check whether the sleeve lining allows a shorter cuff.' },
    question: { text: 'Can we keep the brass cuff buttons?' },
    items: ['sample-top', 'sample-bottom'],
    outfit: { name: 'Saturday errands', activity: 'Everyday', top: 'sample-top', bottom: 'sample-bottom' },
  },
  {
    garment: 'Emerald midi dress',
    serviceId: 'shape-2',
    notes: 'Shorten the dress to just below the knee for a garden party.',
    preserve: 'Scalloped hem border',
    measurements: { garment: 'skirt', valuesCm: { waist: 72, hips: 98 }, source: 'staff', permission: 'yes' },
    appointment: { type: 'final', dayIndex: 2, time: '10:00', description: 'Emerald midi dress: try on the finished hem with the event shoes.' },
    job: {
      status: 'ready for check up', price: 78, materials: 6, hours: 1.15, fitting: 30,
      changes: 'Shorten the dress and reattach the original scalloped hem border.',
      checks: ['Passed', 'Passed', 'Passed'],
      followUp: 'Steam the hem after final fitting and before bagging.',
    },
    question: { text: 'Can you check that the lining stays hidden when I sit?', reply: 'We will check the skirt and lining together at the final fitting.', nextStep: 'Try sitting and walking during the review.' },
    items: ['sample-top', 'sample-athletic'],
    outfit: { name: 'Morning walk', activity: 'Athletic', top: 'sample-top', bottom: 'sample-athletic' },
  },
  {
    garment: 'Mustard canvas jacket',
    serviceId: 'repair-1',
    notes: 'Reinforce the split underarm seam and match the original stitching.',
    measurements: { garment: 'top', valuesCm: { chest: 108, arm: 64, torso: 52 }, source: 'staff', permission: 'yes' },
    job: {
      status: 'complete', price: 36, materials: 3, hours: 0.5, fitting: 10,
      changes: 'Restitch and reinforce the underarm seam with matching thread.',
      checks: ['Passed', 'Passed', 'Passed'],
    },
    question: { text: 'How should I wash the jacket after the repair?', reply: 'Follow the original care label and wash the jacket inside out.', nextStep: 'Care instructions were reviewed at pickup.' },
    items: ['sample-work', 'sample-athletic'],
    outfit: { name: 'Workshop layers', activity: 'Everyday', top: 'sample-work', bottom: 'sample-athletic' },
  },
  {
    garment: 'Plum wrap skirt',
    serviceId: 'details-5',
    notes: 'Add an adjustable tie that feels comfortable over a tucked-in sweater.',
    preserve: 'Original overlap and floral lining',
    measurements: { garment: 'skirt', valuesCm: { waist: 79, hips: 103 }, source: 'home', permission: 'yes' },
    job: {
      status: 'proposal', price: 64, materials: 7, hours: 0.85, fitting: 20,
      changes: 'Replace the fixed fastening with an interior tie and an adjustable outer tie.',
    },
    items: ['sample-top', 'sample-bottom', 'sample-work'],
    outfit: { name: 'Market morning', activity: 'Lounge', top: 'sample-top', bottom: 'sample-bottom' },
  },
];

function seededWardrobe(example, number) {
  const { name, activity, top, bottom } = example.outfit;
  return {
    items: example.items.map(id => ({ id, ...samplePieces[id], sample: true })),
    outfits: [{
      id: `demo-outfit-${number}`, name, activity,
      slots: { top, bottom, shoes: null },
      fit: { topScale: 100, topY: 0, bottomScale: 100, bottomY: 0 },
    }],
  };
}

function addFittingExamples(studio, profile, example, number, now) {
  const { state, requests, quotes } = studio;
  const customerId = profile.id;
  const requestId = `demo-request-${number}`;
  const orderId = `demo-order-${number}`;
  const appointmentId = `demo-appointment-${number}`;
  const measurementId = `demo-measurement-${number}`;
  const ago = days => new Date(now - days * day).toISOString();
  const service = services.find(({ id }) => id === example.serviceId);
  requests.push({
    id: requestId, kind: 'catalog', customerId,
    customer: { customerId, name: profile.name, email: profile.email, phone: profile.phone },
    serviceId: service.id, serviceName: service.name, category: service.category, change: service.name,
    garment: example.garment, notes: example.notes, preserve: example.preserve,
    status: 'Awaiting garment review', createdAt: ago(14),
  });

  const job = example.job;
  const hasOrder = job && job.status !== 'proposal';
  const jobId = hasOrder ? `order:${orderId}` : `request:${requestId}`;
  const staffMeasured = example.measurements.source === 'staff';
  const measured = {
    id: measurementId, customerId, jobId, ...example.measurements,
    valuesCm: { ...example.measurements.valuesCm },
    date: studioDate(ago(11)), by: staffMeasured ? 'Morgan Hemlock' : profile.name, checked: staffMeasured,
  };
  state.measurements.push(measured);
  if (measured.permission === 'yes') profile.measurementId = measurementId;

  if (example.appointment) {
    const { type, dayIndex, time, description } = example.appointment;
    const start = appointmentStart(studioDates(now)[dayIndex], time);
    state.appointments.push({
      id: appointmentId, customerId, jobId, type, tailor, description, status: 'booked',
      origin: type === 'adjustment' ? 'Bought from another brand' : '',
      start: start.toISOString(), end: new Date(+start + 45 * 60_000).toISOString(),
    });
  }

  if (job) {
    const quoteId = `demo-quote-${number}`;
    const quote = { id: quoteId, service: service.name, price: job.price, approvedAt: ago(10), tailor: 'Morgan Hemlock' };
    quotes.push({
      id: quoteId, revision: 1, service: quote.service, status: 'confirmed', tailor: quote.tailor,
      approvedAt: quote.approvedAt, materials: [], observed: null,
      values: { materials: job.materials, hours: job.hours, fitting: job.fitting, rate: 28, overhead: 8, margin: 25, price: job.price },
    });
    const work = { customerId, requestId, garment: example.garment, changes: job.changes, studioAccepted: true, quote };
    if (hasOrder) {
      const complete = job.status === 'complete';
      state.orders.push({
        id: orderId, ...work, status: job.status, canceled: false,
        customerAgreement: { at: ago(9), name: profile.name },
        checks: Object.fromEntries(checks.map((name, index) => [name, job.checks[index]])),
        problems: job.problem ? [{ id: `demo-problem-${number}`, state: 'open', createdAt: ago(3), ...job.problem }] : [],
        followUp: job.followUp,
        fitApproval: complete ? { at: ago(4), name: profile.name } : null,
        pickup: complete ? { status: 'Picked up', date: studioDate(ago(3)) } : { status: 'Awaiting pickup', date: null },
      });
    } else {
      state.proposals.push({ id: `demo-proposal-${number}`, ...work, createdAt: ago(8) });
    }
  }

  if (example.question) {
    state.questions.push({
      id: `demo-question-${number}`, customerId, link: hasOrder ? jobId : `appointment:${appointmentId}`,
      reply: '', nextStep: '', ...example.question, createdAt: ago(2),
    });
  }
}

export function createOfflineSeed(now = Date.now()) {
  const studio = {
    state: { version: 1, customers: [], appointments: [], proposals: [], orders: [], measurements: [], questions: [] },
    requests: [],
    quotes: [],
  };
  const wardrobes = {};
  demoCustomers.forEach(({ id, name, email }, index) => {
    const example = examples[index];
    const number = index + 1;
    const profile = { id, customerId: id, name, email, phone: example ? `661-555-01${String(number).padStart(2, '0')}` : '' };
    studio.state.customers.push(profile);
    wardrobes[id] = example ? seededWardrobe(example, number) : { items: [], outfits: [] };
    if (example) addFittingExamples(studio, profile, example, number, now);
  });
  return { studio, wardrobes };
}
