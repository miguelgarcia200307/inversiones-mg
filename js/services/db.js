// IndexedDB mínimo: guarda la última copia de los datos para consultarlos sin conexión.
const NOMBRE = 'inversionesmg', VERSION = 1, STORE = 'kv';

function abrir() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(NOMBRE, VERSION);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(modo, fn) {
  const db = await abrir();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, modo);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(r?.result); };
    t.onerror = () => { db.close(); reject(t.error); };
    t.onabort = () => { db.close(); reject(t.error); };
  });
}

export async function leer(clave) {
  try { return await tx('readonly', (s) => s.get(clave)); } catch { return undefined; }
}
export async function guardar(clave, valor) {
  try { await tx('readwrite', (s) => s.put(valor, clave)); } catch { /* sin espacio o modo privado: se ignora */ }
}
export async function borrarTodo() {
  try { await tx('readwrite', (s) => s.clear()); } catch { /* */ }
}
