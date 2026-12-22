import type { Config } from '../../config';
import type { MediaHost } from './host';
import { r2MediaHost } from './r2';
import { supabaseMediaHost } from './supabase';

/** The media host of this environment (R2 when chosen and its keys exist, else Supabase Storage), or null when neither is set. */
export function mediaHostFromConfig(um: Config['ustaadMedia']): MediaHost | null {
  if (um.host === 'r2' && um.r2) return r2MediaHost({ ...um.r2, buckets: um.buckets });
  return um.supabase ? supabaseMediaHost({ ...um.supabase, buckets: um.buckets }) : null;
}
