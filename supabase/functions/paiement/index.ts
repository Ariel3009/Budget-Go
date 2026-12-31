import Stripe from 'npm:stripe@17';
import { createClient } from 'npm:@supabase/supabase-js@2';
const env = (k: string) => Deno.env.get(k)!;
const app = env('APP_URL'); // ex. https://monsite.pages.dev/compte.html
const cors = { 'Access-Control-Allow-Origin': new URL(app).origin,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type' };
const reply = (b: unknown, status = 200) => Response.json(b, { status, headers: cors });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  try {
    const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
    const jwt = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
    const { data: { user } } = await db.auth.getUser(jwt);
    if (!user) return reply({ error: 'Non connecté' }, 401);
    const stripe = new Stripe(env('STRIPE_SECRET_KEY'));
    const { offre } = await req.json();
    const { data: a } = await db.from('abonnements').select('*').eq('user_id', user.id).maybeSingle();
    // déjà abonné : on ouvre le portail, jamais un second abonnement
    if (offre === 'portail' || ['active', 'trialing', 'past_due'].includes(a?.statut)) {
      if (!a?.client_stripe) return reply({ error: 'Aucun abonnement' }, 400);
      const p = await stripe.billingPortal.sessions.create({ customer: a.client_stripe, return_url: app });
      return reply({ url: p.url });
    }
    const price = offre === 'mensuel' ? env('PRIX_MENSUEL') : offre === 'annuel' ? env('PRIX_ANNUEL') : null;
    if (!price) return reply({ error: 'Offre inconnue' }, 400);
    const s = await stripe.checkout.sessions.create({
      mode: 'subscription', line_items: [{ price, quantity: 1 }],
      ...(a?.client_stripe ? { customer: a.client_stripe } : { customer_email: user.email }),
      subscription_data: { metadata: { user_id: user.id } },
      success_url: app, cancel_url: app,
    });
    return reply({ url: s.url });
  } catch (e) { console.error(e); return reply({ error: 'Paiement indisponible' }, 500); }
});
