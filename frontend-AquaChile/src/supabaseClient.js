import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://nwbyvysesifjmtedkhcy.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_4DFEO7dYXEAM-DJtZc2-dw_1EFNLyrU';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);