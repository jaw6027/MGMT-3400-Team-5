export const studioTimeZone = 'America/Los_Angeles';
export const appointmentSlots = ['10:00', '11:00', '14:00', '15:00'];
export const appointmentTailors = ['CraftNDetail studio'];

const studioClock = new Intl.DateTimeFormat('en-US', {
  timeZone: studioTimeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZoneName: 'longOffset',
});

function clockParts(value) {
  return Object.fromEntries(studioClock.formatToParts(new Date(value)).map(({type, value}) => [type, value]));
}

export function studioDate(value) {
  const {year, month, day} = clockParts(value);
  return `${year}-${month}-${day}`;
}

export function studioTime(value) {
  const {hour, minute} = clockParts(value);
  return `${hour}:${minute}`;
}

export function appointmentStart(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return new Date(NaN);
  const utcGuess = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(utcGuess)) return new Date(NaN);
  const offsetAt = value => clockParts(value).timeZoneName.slice(3);
  const guess = new Date(`${date}T${time}:00${offsetAt(utcGuess)}`);
  const start = new Date(`${date}T${time}:00${offsetAt(guess)}`);
  if (!Number.isFinite(+start) || studioDate(start) !== date || studioTime(start) !== time) return new Date(NaN);
  return start;
}

export function studioDates(now = Date.now()) {
  const date = new Date(`${studioDate(now)}T12:00:00Z`);
  const days = [];
  for (let n = 0; n < 35; n++) {
    date.setUTCDate(date.getUTCDate() + 1);
    const weekday = date.getUTCDay();
    if (weekday >= 2) days.push(date.toISOString().slice(0, 10));
  }
  return days;
}
