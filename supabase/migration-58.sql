-- ============================================================
-- MIGRATION 58 — la pioche du swipe, filtrée
-- ============================================================
--
-- À lancer dans le SQL Editor. Rejouable. (Déjà appliquée en base.)
--
-- Le swipe peut se limiter à des rayons (Hauts, Vestes…) et à des
-- couleurs. Deux paramètres de plus, nuls par défaut : un appel sans
-- filtre pioche dans tout le catalogue, comme avant. L'ancienne
-- signature à trois paramètres est retirée, sinon les deux versions se
-- feraient concurrence à l'appel.

drop function if exists public.pioche_de_pieces(text[], integer, uuid[]);

create or replace function public.pioche_de_pieces(
  p_taxonomie text[],
  p_n integer default 240,
  p_exclus uuid[] default null,
  p_rayons text[] default null,
  p_couleurs text[] default null
)
returns table(
  id uuid, slug text, name text, image_url text, images text[],
  prix integer, currency text, price_cents integer, price_eur_cents integer,
  available boolean, tags text[], couleurs text[], rayon text,
  brand_slug text, brand_name text
)
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_n int := least(greatest(coalesce(p_n, 240), 1), 400);
  v_marge int := least(coalesce(array_length(p_exclus, 1), 0), 400);
  v_rayons text[] := case when coalesce(array_length(p_rayons, 1), 0) = 0 then null else p_rayons[1:12] end;
  v_couleurs text[] := case when coalesce(array_length(p_couleurs, 1), 0) = 0 then null else p_couleurs[1:8] end;
begin
  return query execute format($q$
  with tires as materialized (
    select p.id
    from public.products p
    join public.brands b on b.id = p.brand_id and b.status = 'published'
    where p.status = 'published'
      and p.retired_at is null
      and p.a_un_visuel
      and (%L::text[] is null or p.categories && %L::text[])
      and (%L::text[] is null or p.couleurs && %L::text[])
    order by random()
    limit %s
  ),
  gardes as (
    select t.id from tires t
    where %L::uuid[] is null or not (t.id = any (%L::uuid[]))
    limit %s
  )
  select
    p.id, p.slug, p.name, p.image_url,
    (select array_agg(x) from (select x from unnest(p.images) with ordinality u(x, n) order by u.n limit 6) q),
    coalesce(p.price_eur_cents, p.price_cents), p.currency, p.price_cents, p.price_eur_cents,
    p.available, p.tags, p.couleurs,
    (select u.c from unnest(p.categories) with ordinality u(c, n) where u.c = any (%L::text[]) order by u.n limit 1),
    b.slug, b.name
  from gardes g
  join public.products p on p.id = g.id
  join public.brands b on b.id = p.brand_id
  $q$, v_rayons, v_rayons, v_couleurs, v_couleurs, v_n + v_marge, p_exclus, p_exclus, v_n, p_taxonomie);
end;
$$;

grant execute on function public.pioche_de_pieces(text[], integer, uuid[], text[], text[]) to anon, authenticated;
