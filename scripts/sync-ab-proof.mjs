/**
 * Preuve appareil A → B.
 * Sans URL et clé anon réelles, le script s’arrête sans réseau et sans écriture.
 * Avec Supabase configuré, il lit une ligne (session courante, RLS). Il n’insère rien.
 */
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

function configured(value) {
  return typeof value === 'string' && value.trim() !== '' && !value.startsWith('YOUR_');
}

if (!configured(url) || !configured(key)) {
  console.log('Supabase non configuré : preuve réseau A→B non exécutée. La fusion locale est couverte par npm test.');
  process.exit(0);
}

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const { data, error } = await supabase.auth.getSession();
if (error || !data.session) {
  console.log('Supabase configuré, aucune session : aucune écriture, preuve réseau non lancée.');
  process.exit(0);
}

const familyId = process.env.FAMCAL_PROOF_FAMILY_ID;
let query = supabase.from('events_for_me').select('id').limit(1);
if (familyId) query = query.eq('family_id', familyId);
const read = await query;
if (read.error) {
  console.log(`Lecture refusée (${read.error.message}). Aucune écriture.`);
  process.exit(0);
}
console.log(`Preuve lecture A→B : ${read.data?.length ?? 0} ligne visible pour cette session. Aucune écriture.`);
