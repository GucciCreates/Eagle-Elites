import { createClient as connect } from '@supabase/supabase-js';
import { patientFetch } from '@/lib/supabase/patient-fetch';
import { auth, onPhone } from './phone-login';

const supabase = onPhone(connect(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth, global: { fetch: patientFetch } }));

export const createClient = () => supabase;
