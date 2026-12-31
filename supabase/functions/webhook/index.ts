import Stripe from 'npm:stripe@17';
import { createClient } from 'npm:@supabase/supabase-js@2';
const env = (k: string) => Deno.env.get(k)!;

Deno.serve(async (req) => {
  const stripe = new Stripe(env('STRIPE_SECRET_KEY'));
  let event;
  try { // refuse tout message non signé par Stripe
    event = await stripe.webhooks.constructEventAsync(await req.text(),
      req.headers.get('stripe-signature')!, env('STRIPE_WEBHOOK_SECRET'));
  } catch { return new Response('signature invalide', { status: 400 }); }
  if (!event.type.startsWith('customer.subscription.')) return new Response('ignoré');
  // état relu chez Stripe : l'ordre d'arrivée des messages n'a pas d'importance
  const s: any = await stripe.subscriptions.retrieve((event.data.object as any).id);
  const user_id = s.metadata.user_id;
  if (!user_id) return new Response('sans utilisateur');
  const end = s.items.data[0]?.current_period_end ?? s.current_period_end;
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
  const { error } = await db.from('abonnements').upsert({ user_id, statut: s.status,
    fin: new Date(end * 1000).toISOString(), client_stripe: s.customer, abonnement_stripe: s.id });
  return error ? new Response('erreur base', { status: 500 }) : new Response('ok');
});
