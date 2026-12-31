create table public.sauvegardes(user_id uuid primary key references auth.users on delete cascade,
  data jsonb not null check (jsonb_typeof(data->'ops')='array' and pg_column_size(data)<1000000),
  version int not null default 1, updated_at timestamptz not null default now());
create table public.historique(id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade, data jsonb not null, version int, le timestamptz default now());
create table public.abonnements(user_id uuid primary key references auth.users on delete cascade,
  statut text not null, fin timestamptz not null, client_stripe text, abonnement_stripe text);
alter table public.sauvegardes enable row level security;
alter table public.historique enable row level security;
alter table public.abonnements enable row level security;
revoke all on public.sauvegardes, public.historique, public.abonnements from anon, authenticated;
grant select, insert, update on public.sauvegardes to authenticated;
grant select on public.historique, public.abonnements to authenticated;
grant all on public.sauvegardes, public.historique, public.abonnements to service_role;

create function public.est_premium() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.abonnements where user_id=auth.uid() and statut in('active','trialing') and fin>now()-interval '3 days') $$;

create policy lire on public.sauvegardes for select using (user_id=auth.uid());
create policy creer on public.sauvegardes for insert with check (user_id=auth.uid() and public.est_premium());
create policy modifier on public.sauvegardes for update using (user_id=auth.uid()) with check (user_id=auth.uid() and public.est_premium());
create policy lire on public.historique for select using (user_id=auth.uid());
create policy lire on public.abonnements for select using (user_id=auth.uid());

-- garde les 10 versions précédentes
create function public.archiver() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.historique(user_id,data,version) values(old.user_id,old.data,old.version);
  delete from public.historique where user_id=old.user_id and id not in
    (select id from public.historique where user_id=old.user_id order by id desc limit 10);
  new.updated_at=now(); return new;
end $$;
create trigger archiver before update on public.sauvegardes for each row execute function public.archiver();

create function public.supprimer_compte() returns void language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.abonnements where user_id=auth.uid() and statut in('active','trialing','past_due')) then
    raise exception 'Résiliez d’abord votre abonnement (la suppression sera possible à la fin de la période).';
  end if;
  delete from auth.users where id=auth.uid();
end $$;
revoke execute on function public.supprimer_compte() from public, anon;
grant execute on function public.supprimer_compte() to authenticated;
