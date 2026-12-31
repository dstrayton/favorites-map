import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
import { createCloudStore } from './cloud-store.js?v=mobile-2';
import { validatePins } from './validation.js';

let client = null, store = null;
const listeners = new Set();
const emit = event => listeners.forEach(listener => listener(event));
export const onCloudChange = listener => { listeners.add(listener); return () => listeners.delete(listener); };
export const getUser = () => store?.getUser() || null;
export const loadPins = () => store?.loadPins() || [];
const ready = () => { if (!store) throw new Error('Complete the Supabase setup and sign in first.'); return store; };
export const savePin = pin => ready().save(pin);
export const updatePin = (id, pin) => ready().update(id, pin);
export const deletePin = id => ready().remove(id);
export const importPins = data => ready().import(data);
export const refreshCloudPins = () => ready().refresh();
export function readOldBrowserPins() {
  const key = `favorites-map:v1:${new URL('../', import.meta.url).pathname}`;
  const raw = localStorage.getItem(key);
  return raw ? validatePins(JSON.parse(raw)) : [];
}
export async function initializeCloud() {
  if (!/^https:\/\/[^/]+\/?$/.test(SUPABASE_URL) || !SUPABASE_PUBLISHABLE_KEY.startsWith('sb_publishable_'))
    throw new Error('Add your Supabase project URL and publishable key to src/config.js. See SETUP.md.');
  if (!globalThis.supabase?.createClient) throw new Error('The Supabase library did not load. Check your internet connection and refresh.');
  client = globalThis.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {persistSession:true, autoRefreshToken:true, detectSessionInUrl:false,
      storageKey:`my-spots-auth:${new URL('../', import.meta.url).pathname}`},
    global: {fetch: (input, init = {}) => fetch(input, {...init, signal: init.signal || AbortSignal.timeout(20000)})},
  });
  store = createCloudStore(client, emit);
  // Supabase callbacks must stay synchronous. UI schedules refresh separately.
  client.auth.onAuthStateChange((_event, session) => store.setUser(session?.user || null));
  const {data, error} = await client.auth.getSession();
  if (error) throw error;
  store.setUser(data.session?.user || null);
  return getUser();
}
export async function signIn(email, password) {
  if (!client) throw new Error('Supabase is not configured yet.');
  const {data, error} = await client.auth.signInWithPassword({email, password});
  if (error) throw error;
  store.setUser(data.user);
}
export async function signOut() {
  if (!client) return;
  const {error} = await client.auth.signOut({scope:'local'});
  if (error) throw error;
  store.setUser(null);
}
