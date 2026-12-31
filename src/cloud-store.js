import { validatePins } from './validation.js';

// All requests are serialized. Identity generations discard late responses from
// an old login, so one account can never populate another account's UI.
export function createCloudStore(client, emit = () => {}) {
  let user = null, pins = [], generation = 0, tail = Promise.resolve();
  const report = (type, extra = {}) => emit({type, ...extra});
  function setUser(next) {
    if (user?.id === next?.id) { user = next; return; }
    generation++; user = next; pins = [];
    report('auth', {user}); report('data');
  }
  function serialize(operation) {
    const actor = user, epoch = generation;
    if (!actor) return Promise.reject(new Error('Sign in to your My Spots account first.'));
    const current = () => {
      if (epoch !== generation || actor.id !== user?.id) throw new Error('Your sign-in changed. Please try again.');
    };
    const task = tail.then(async () => {
      current(); report('status', {message:'Saving / checking your cloud collection…'});
      try {
        const result = await operation(actor, current);
        current(); report('status', {message:'Saved in Supabase · Available on your other devices'});
        return result;
      } catch (error) {
        if (epoch === generation) report('status', {message:'Cloud request failed. Check your connection or resume your Supabase project. Unsaved changes have not been confirmed.', error:true});
        throw error;
      }
    });
    tail = task.catch(() => {});
    return task;
  }
  function rowsFor(incoming, actor) {
    return incoming.map(({id, name, lat, lng, category, description, meal}) =>
      ({id, user_id:actor.id, name, lat, lng, category, description, meal}));
  }
  async function readAll(actor, current) {
    const rows = [];
    // Supabase's usual default response cap is 1,000 rows; page explicitly.
    for (let offset = 0; ; offset += 500) {
      const {data, error} = await client.from('pins').select('id,name,lat,lng,category,description,meal')
        .eq('user_id', actor.id).order('id').range(offset, offset + 499);
      if (error) throw error;
      current(); rows.push(...data);
      if (data.length < 500) break;
    }
    return validatePins(rows);
  }
  return {
    setUser,
    getUser: () => user,
    loadPins: () => pins.map(pin => ({...pin})),
    refresh: () => serialize(async (actor, current) => {
      const latest = await readAll(actor, current);
      current(); pins = latest; report('data');
      return latest;
    }),
    save: pin => serialize(async (actor, current) => {
      const clean = validatePins([{...pin, id:crypto.randomUUID()}])[0];
      const {data, error} = await client.from('pins').insert(rowsFor([clean], actor)[0])
        .select('id,name,lat,lng,category,description,meal').single();
      if (error) throw error;
      current(); const stored = validatePins([data])[0];
      pins = [...pins.filter(p => p.id !== stored.id), stored]; report('data');
      return stored.id;
    }),
    update: (id, pin) => serialize(async (actor, current) => {
      const clean = validatePins([{...pin, id}])[0];
      // Preserve the identity and owner; edit fields on the existing row only.
      const {name, lat, lng, category, description, meal} = clean;
      const {data, error} = await client.from('pins').update({name, lat, lng, category, description, meal})
        .eq('user_id', actor.id).eq('id', id)
        .select('id,name,lat,lng,category,description,meal').single();
      if (error) throw error;
      current(); const stored = validatePins([data])[0];
      pins = pins.map(existing => existing.id === id ? stored : existing);
      report('data'); return stored.id;
    }),
    remove: id => serialize(async (actor, current) => {
      const {error} = await client.from('pins').delete().eq('user_id', actor.id).eq('id', id);
      if (error) throw error;
      current(); pins = pins.filter(pin => pin.id !== id); report('data');
    }),
    import: value => {
      // Reject the whole malformed backup before sending any writes.
      let incoming;
      try { incoming = validatePins(value); } catch (error) { return Promise.reject(error); }
      return serialize(async (actor, current) => {
        if (incoming.length) {
          // Single statement is atomic; existing IDs are kept, not overwritten.
          const {error} = await client.from('pins').upsert(rowsFor(incoming, actor),
            {onConflict:'user_id,id', ignoreDuplicates:true});
          if (error) throw error;
          current();
        }
        const latest = await readAll(actor, current);
        current(); pins = latest; report('data');
        return incoming.length;
      });
    },
  };
}
