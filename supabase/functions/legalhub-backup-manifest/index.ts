import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import {handler} from './core.mjs';
// No emails, agenda calls or mutation endpoints. The service key never leaves
// the managed runtime; the independent backup key can only read this snapshot.
Deno.serve((req:Request)=>handler(req,Deno.env.get('LEGALHUB_BACKUP_KEY')||'',createClient(
 Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
 {auth:{persistSession:false,autoRefreshToken:false}}
)));
