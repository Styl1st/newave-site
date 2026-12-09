-- ============================================================
-- MIGRATION 57 — la pioche du swipe, planifiée avec ses valeurs
-- ============================================================
--
-- À lancer dans le SQL Editor. Rejouable. (Déjà appliquée en base.)
--
-- Le swipe affichait « La pile n'a pas pu venir » au premier essai et
-- marchait au second. La pioche (migration 55) tournait avec un plan
-- générique, faute de connaître ses paramètres : 1,6 s à chaud, plus de
-- 3 s à froid, soit au-delà du délai de 3 s du rôle anon. Écrite avec
-- EXECUTE format, comme la recherche (migration 54), elle prend 0,16 s.
--
-- Elle rend aussi jusqu'à six photos par pièce (trois avant) : le swipe
-- les fait défiler d'un appui, comme Tinder.

create or replace function public.pioche_de_pieces(
  p_taxonomie text[],
  p_n integer default 240,
  p_exclus uuid[] default null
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
begin
  return query execute format($q$
  with tires as materialized (
    select p.id
    from public.products p
    join public.brands b on b.id = p.brand_id and b.status = 'published'
    where p.status = 'published'
      and p.retired_at is null
      and p.a_un_visuel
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
  $q$, v_n + v_marge, p_exclus, p_exclus, v_n, p_taxonomie);
end;
$$;

grant execute on function public.pioche_de_pieces(text[], integer, uuid[]) to anon, authenticated;
