import { randomUUID } from 'node:crypto';
import { services } from '../src/catalog-data.js';

export function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

export function object(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(400, 'Enter a valid record.');
  }
  return value;
}

export function text(value, limit, label, required = false) {
  const clean = typeof value === 'string' ? value.trim() : '';
  if ((required && !clean) || clean.length > limit || (value != null && typeof value !== 'string')) {
    fail(400, `Enter ${required ? 'a ' : 'a valid '}${label} of up to ${limit} characters.`);
  }
  return clean;
}

export function validId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
}

const designChanges = ['Shorten to knee length', 'Keep original length; discuss options'];
const catalogFields = {
  condition: 700,
  preserve: 400,
  fit: 700,
  inspiration: 1000,
  budget: 100,
  requestedDate: 10,
  leftovers: 40,
};

export function buildRequest(input, customer) {
  object(input);
  const record = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    customerId: customer.id,
    customer: {
      customerId: customer.id,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
    },
  };

  if (input.kind === 'catalog') {
    const serviceId = text(input.serviceId, 80, 'service');
    const service = services.find(candidate => candidate.id === serviceId);
    if (serviceId && !service) fail(400, 'Choose a service from the catalog.');
    return {
      ...record,
      kind: 'catalog',
      serviceId,
      serviceName: service?.name ?? 'My own clothing idea',
      category: service?.category ?? 'custom-idea',
      change: service?.name ?? 'Discuss my clothing idea',
      garment: text(input.garment, 150, 'garment description', true),
      notes: text(input.notes, 1500, 'description of your idea', true),
      ...Object.fromEntries(Object.entries(catalogFields).map(([key, max]) => [key, text(input[key], max, key)])),
      status: 'Awaiting garment review',
    };
  }

  if (input.kind !== undefined && input.kind !== 'design') fail(400, 'Choose a request type.');
  if (!designChanges.includes(input.change)) fail(400, 'Choose the proposed skirt alteration.');
  return {
    ...record,
    change: input.change,
    notes: text(input.notes, 500, 'note'),
    status: 'Awaiting fitting',
  };
}

export function requestInUse(state, requestId) {
  const jobId = `request:${requestId}`;
  return state.orders.some(order => order.requestId === requestId) ||
    state.measurements.some(measurement => measurement.jobId === jobId) ||
    state.appointments.some(appointment => appointment.status === 'booked' && appointment.jobId === jobId);
}

const valueLimits = {
  materials: 1_000_000,
  hours: 10_000,
  rate: 1_000_000,
  overhead: 1_000_000,
  fitting: 600_000,
  margin: 99.99,
  price: 1_000_000_000_000_000,
};

function number(value, max, min = 0) {
  if (!Number.isFinite(value) || value < min || value > max) fail(400, 'Enter valid quote costs and times.');
  return value;
}

function items(value, parse) {
  if (!Array.isArray(value)) fail(400, 'Enter valid quote records.');
  return value.map(parse);
}

function material(row) {
  object(row);
  if (!['source', 'hypothetical'].includes(row.basis)) fail(400, 'Choose a material price basis.');
  const sourced = row.basis === 'source';
  return {
    name: text(row.name, 120, 'material name', true),
    supplier: text(row.supplier, 120, 'supplier'),
    price: number(row.price, 1_000_000),
    packageQuantity: number(row.packageQuantity, 1_000_000, 0.000001),
    unit: text(row.unit, 40, 'unit of measure', true),
    used: number(row.used, 1_000_000),
    basis: row.basis,
    reference: text(row.reference, 300, 'source reference', sourced),
    date: text(row.date, 10, 'source date', sourced),
  };
}

function observation(value) {
  object(value);
  const methods = {};
  for (const activity of ['labor', 'fitting']) {
    const method = value.methods?.[activity];
    if (['timer', 'manual', 'mixed'].includes(method)) methods[activity] = method;
  }
  return {
    labor: number(value.labor, 36_000_000),
    fitting: number(value.fitting, 36_000_000),
    date: text(value.date, 10, 'observation date', true),
    methods,
  };
}

function estimate(record) {
  const values = object(record.values);
  let observed = null;
  if (record.observed != null) {
    const samples = items(record.observed.samples, sample => {
      if (!validId(sample?.quoteId)) fail(400, 'Choose valid observation records.');
      return { ...observation(sample), quoteId: sample.quoteId };
    });
    if (!samples.length) fail(400, 'Choose valid observation records.');
    observed = {
      count: samples.length,
      samples,
      labor: samples.reduce((sum, sample) => sum + sample.labor, 0) / samples.length,
      fitting: samples.reduce((sum, sample) => sum + sample.fitting, 0) / samples.length,
    };
  }
  return {
    values: Object.fromEntries(Object.entries(valueLimits).map(([key, max]) => [key, number(values[key], max)])),
    materials: items(record.materials ?? [], material),
    observed,
  };
}

export function quoteRecord(input, previous) {
  object(input);
  if (!validId(input.id)) fail(400, 'Choose a valid quote.');
  if (previous ? previous.revision !== input.revision : input.revision != null) {
    fail(409, 'This quote changed. Reopen it before editing.');
  }
  if (!['draft', 'confirmed'].includes(input.status)) fail(400, 'Choose a quote status.');
  const confirmed = input.status === 'confirmed';
  const record = {
    id: input.id,
    revision: (previous?.revision ?? 0) + 1,
    service: text(input.service, 120, 'service name', true),
    status: input.status,
    ...estimate(input),
    tailor: confirmed ? text(input.tailor, 80, 'reviewing tailor', true) : null,
    approvedAt: null,
  };
  const previousApproval = previous?.status === 'confirmed' && previous.approvedAt === input.approvedAt &&
    ['service', 'values', 'materials', 'observed', 'tailor'].every(key =>
      JSON.stringify(record[key]) === JSON.stringify(previous[key]));
  if (confirmed) record.approvedAt = previousApproval ? previous.approvedAt : new Date().toISOString();

  if (input.actual != null) {
    const actual = object(input.actual);
    const baseline = previous?.actual?.baseline ?? (confirmed ? estimate(record) : null);
    record.actual = {
      baseline,
      materials: items(actual.materials ?? [], material),
      noMaterials: actual.noMaterials === true,
      observation: actual.observation == null ? null : observation(actual.observation),
      rate: actual.rate == null ? null : number(actual.rate, 1_000_000),
      overhead: actual.overhead == null ? null : number(actual.overhead, 1_000_000),
    };
  }
  return record;
}
