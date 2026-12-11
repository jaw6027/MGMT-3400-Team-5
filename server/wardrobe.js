import { Buffer } from 'node:buffer';

const categories = ['top', 'bottom', 'shoes'];
const activities = ['Everyday', 'Lounge', 'Athletic', 'Work'];
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const imageLimit = 2 * 1024 * 1024;
const wardrobeLimit = 50 * 1024 * 1024;

function requireRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Enter valid wardrobe details.');
  }
  return value;
}

function recordId(value) {
  if (typeof value !== 'string' || !uuid.test(value)) {
    throw new Error('Choose a valid wardrobe record.');
  }
  return value;
}

function clothingImage(value) {
  if (typeof value !== 'string' || value.length > imageLimit) {
    throw new Error('Choose a clothing photo that is under 2 MB after resizing.');
  }
  const comma = value.indexOf(',');
  const type = value.slice(0, comma);
  const encoded = value.slice(comma + 1);
  const bytes = Buffer.from(encoded, 'base64');
  const png = type === 'data:image/png;base64' && bytes.subarray(0, 8).equals(pngSignature);
  const webp = type === 'data:image/webp;base64' && bytes.length >= 20 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' &&
    bytes.readUInt32LE(4) + 8 === bytes.length;
  if ((!png && !webp) || bytes.toString('base64') !== encoded) {
    throw new Error('Choose a valid PNG or WebP clothing photo.');
  }
  return value;
}

function normalizeRecord(collection, input) {
  const { id, name, activity, category, image, slots, fit } = requireRecord(input);
  const record = { id: recordId(id), name: typeof name === 'string' ? name.trim() : '', activity };
  if (!record.name || record.name.length > 255 || !activities.includes(activity)) {
    throw new Error('Enter a name and choose an activity.');
  }
  if (collection === 'items') {
    if (!categories.includes(category)) throw new Error('Choose a clothing type.');
    return { ...record, category, image: clothingImage(image) };
  }

  const outfitSlots = requireRecord(slots);
  const normalizedSlots = Object.fromEntries(categories.map(key => [key, outfitSlots[key] == null ? null : recordId(outfitSlots[key])]));
  if (!Object.values(normalizedSlots).some(Boolean)) throw new Error('Add at least one clothing item to the outfit.');
  const placement = requireRecord(fit);
  const bounds = { topScale: [60, 150], topY: [-40, 40], bottomScale: [60, 150], bottomY: [-40, 40] };
  const normalizedFit = Object.fromEntries(Object.entries(bounds).map(([key, [min, max]]) => {
    const value = placement[key];
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new Error('Choose valid photo placement settings.');
    }
    return [key, value];
  }));
  return { ...record, slots: normalizedSlots, fit: normalizedFit };
}

export function createWardrobeStore(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS wardrobe_records (
      customer_id TEXT NOT NULL,
      collection TEXT NOT NULL CHECK (collection IN ('items', 'outfits')),
      id TEXT NOT NULL,
      value TEXT NOT NULL,
      PRIMARY KEY (customer_id, collection, id)
    );
  `);
  const list = database.prepare('SELECT collection, value FROM wardrobe_records WHERE customer_id = ? ORDER BY rowid');
  const hasItem = database.prepare("SELECT 1 FROM wardrobe_records WHERE customer_id = ? AND collection = 'items' AND id = ?");
  const upsert = database.prepare(`
    INSERT INTO wardrobe_records (customer_id, collection, id, value) VALUES (?, ?, ?, ?)
    ON CONFLICT (customer_id, collection, id) DO UPDATE SET value = excluded.value
  `);
  const remove = database.prepare('DELETE FROM wardrobe_records WHERE customer_id = ? AND collection = ? AND id = ?');
  const usage = database.prepare('SELECT COALESCE(SUM(length(CAST(value AS BLOB))), 0) AS bytes FROM wardrobe_records WHERE customer_id = ?');

  return {
    read(userId) {
      const wardrobe = { items: [], outfits: [] };
      for (const row of list.all(userId)) wardrobe[row.collection].push(JSON.parse(row.value));
      return wardrobe;
    },
    write(userId, collection, body) {
      const { operation, records } = requireRecord(body);
      if (!['items', 'outfits'].includes(collection) || !['put', 'delete'].includes(operation) ||
          !Array.isArray(records) || !records.length || records.length > 12) {
        throw new Error('Choose between 1 and 12 wardrobe records to save or remove.');
      }
      const entries = operation === 'delete' ? records.map(recordId) : records.map(record => normalizeRecord(collection, record));

      database.exec('BEGIN IMMEDIATE');
      try {
        if (operation === 'delete') {
          for (const id of entries) remove.run(userId, collection, id);
        } else {
          for (const record of entries) {
            if (collection === 'outfits' && Object.values(record.slots).some(id => id && !hasItem.get(userId, id))) {
              throw new Error('Choose clothing already in your wardrobe.');
            }
            upsert.run(userId, collection, record.id, JSON.stringify(record));
          }
          if (usage.get(userId).bytes > wardrobeLimit) {
            throw new Error('Your wardrobe storage is full. Remove some photos and try again.');
          }
        }
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
