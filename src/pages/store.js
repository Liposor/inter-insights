// Adaptador das operações usadas pelos repositórios de pesquisas e apresentações.
const key = 'inter-insights:documents:v1';
export class Timestamp {
  constructor(ms) { this.localTimestamp = ms; }
  static fromMillis(ms) { return new Timestamp(ms); }
  toMillis() { return this.localTimestamp; }
  valueOf() { return this.localTimestamp; }
}
export const serverTimestamp = () => Timestamp.fromMillis(Date.now());
function read() {
  const raw = localStorage.getItem(key);
  return raw ? JSON.parse(raw, (_, value) => value && typeof value.localTimestamp === 'number'
    ? Timestamp.fromMillis(value.localTimestamp) : value)
    : { 'orgs/inter-limeira/members/local-admin': { name: 'Administrador local', role: 'admin' } };
}
export function doc(parent, ...parts) {
  const path = [parent.path, ...parts].filter(Boolean).join('/');
  return { path, id: path.split('/').at(-1) };
}
export const collection = doc;
function snapshot(ref, records) {
  return { id: ref.id, ref, exists: () => Object.hasOwn(records, ref.path), data: () => records[ref.path] };
}
export const getDocFromServer = async ref => snapshot(ref, read());
export function runTransaction(db, action) {
  return navigator.locks.request(key, async () => {
    const records = read();
    const result = await action({
      get: async ref => snapshot(ref, records),
      set: (ref, value) => { records[ref.path] = value; },
      update: (ref, patch) => {
        if (!Object.hasOwn(records, ref.path)) throw new Error('Registro indisponível.');
        Object.assign(records[ref.path], patch);
      },
      delete: ref => { delete records[ref.path]; }
    });
    localStorage.setItem(key, JSON.stringify(records));
    return result;
  });
}
export const setDoc = (ref, data) => runTransaction(null, tx => tx.set(ref, data));
export const updateDoc = (ref, patch) => runTransaction(null, tx => tx.update(ref, patch));
export const deleteDoc = ref => runTransaction(null, tx => tx.delete(ref));
export function writeBatch(db) {
  const operations = [];
  return {
    set: (ref, data) => operations.push(tx => tx.set(ref, data)),
    delete: ref => operations.push(tx => tx.delete(ref)),
    commit: () => runTransaction(db, tx => operations.forEach(apply => apply(tx)))
  };
}
export const where = (field, op, value) => ({ field, value });
export const orderBy = (sort, direction = 'asc') => ({ sort, direction });
export const limit = size => ({ size });
export const startAfter = cursor => ({ cursor });
export const query = (source, ...constraints) => ({ ...source, constraints: [...(source.constraints || []), ...constraints] });
export async function getDocsFromServer(source) {
  const records = read();
  const prefix = source.path + '/';
  let docs = Object.keys(records).filter(path => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
    .sort().map(path => snapshot(doc(source, path.slice(prefix.length)), records));
  for (const rule of source.constraints || []) {
    if (rule.field) docs = docs.filter(item => item.data()[rule.field] === rule.value);
    if (rule.sort) docs.sort((a,b) => {
      const x = a.data()[rule.sort], y = b.data()[rule.sort];
      return (x < y ? -1 : x > y ? 1 : 0) * (rule.direction === 'desc' ? -1 : 1);
    });
    if (rule.cursor) docs = docs.slice(docs.findIndex(item => item.id === rule.cursor.id) + 1);
    if (rule.size) docs = docs.slice(0, rule.size);
  }
  return { docs, empty: docs.length === 0 };
}
export async function getCountFromServer(source) {
  const { docs } = await getDocsFromServer(source);
  return { data: () => ({ count: docs.length }) };
}
