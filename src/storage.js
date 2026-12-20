// Browser storage is scoped to this repository path and this browser.
const KEY = `favorites-map:v1:${new URL('../', import.meta.url).pathname}`;
export function validatePins(value) {
  const list = Array.isArray(value) ? value : value?.pins;
  if (!Array.isArray(list) || list.length > 10000) throw new Error('Choose a valid favorites backup containing at most 10,000 pins.');
  const ids = new Set();
  return list.map(p => {
    if (!p || typeof p.name !== 'string' || !p.name.trim() || p.name.length > 500 ||
      typeof p.lat !== 'number' || !Number.isFinite(p.lat) || Math.abs(p.lat) > 90 ||
      typeof p.lng !== 'number' || !Number.isFinite(p.lng) || Math.abs(p.lng) > 180 ||
      !['food', 'activity'].includes(p.category) ||
      typeof p.description !== 'string' || p.description.length > 20000) throw new Error('The backup contains an invalid pin. Nothing was imported.');
    if (p.rating !== undefined && (!Number.isInteger(p.rating) || p.rating < 0 || p.rating > 5)) throw new Error('The backup contains an invalid legacy rating.');
    if (p.meal !== undefined && p.meal !== null && !['breakfast', 'lunch', 'dinner'].includes(p.meal)) throw new Error('The backup contains an invalid meal type.');
    const id = typeof p.id === 'string' && /^[\w-]{1,100}$/.test(p.id) ? p.id : crypto.randomUUID();
    if (ids.has(id)) throw new Error('The backup contains duplicate pin IDs.');
    ids.add(id);
    return {id, lat:p.lat, lng:p.lng, name:p.name, category:p.category, ...(p.rating !== undefined ? {rating:p.rating} : {}), description:p.description, meal:p.category === 'food' ? (p.meal ?? null) : null};
  });
}
export function loadPins() {
  const raw = localStorage.getItem(KEY);
  return raw === null ? [] : validatePins(JSON.parse(raw));
}
function commit(pins) {
  localStorage.setItem(KEY, JSON.stringify(validatePins(pins)));
}
export async function savePin(pin) {
  const pins = loadPins();
  const id = crypto.randomUUID();
  commit([...pins, {...pin, id}]);
  return id;
}
export async function deletePin(id) {
  commit(loadPins().filter(p => p.id !== id));
}
export function importPins(data) {
  const incoming = validatePins(data);
  const merged = new Map(loadPins().map(p => [p.id, p]));
  // Import never overwrites an existing pin with the same ID.
  incoming.forEach(p => { if (!merged.has(p.id)) merged.set(p.id, p); });
  commit([...merged.values()]);
  return incoming.length;
}
