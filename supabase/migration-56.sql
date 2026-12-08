-- ============================================================
-- MIGRATION 56 — les drops, repérés tout seuls
-- ============================================================
--
-- À lancer dans le SQL Editor. Rejouable.
--
-- Chaque nuit, la relecture des catalogues (migration 52) ajoute les
-- pièces que les marques viennent de mettre en ligne. Leur `created_at`
-- est donc le jour où on les a vues tomber : c'est tout ce qu'il faut
-- pour un fil « Ça vient de tomber », sans agenda tenu à la main.
--
-- Une seule exception : le premier import d'une marque fait arriver tout
-- son catalogue d'un coup. Ce n'est pas un drop, on l'écarte en ignorant
-- les pièces arrivées dans les 24 heures qui suivent sa toute première.
--
-- Fonction et non table, comme la vitrine : lue en visiteur, la table
-- passe ses règles d'accès pièce par pièce (migration 54).

create index if not exists products_arrivee_idx
  on public.products (created_at desc)
  where status = 'published' and retired_at is null and a_un_visuel;

create index if not exists products_premiere_idx
  on public.products (brand_id, created_at);

create or replace function public.derniers_drops(
  p_jours integer default 14,
  p_par_drop integer default 12
)
returns table(
  jour date, brand_id uuid, brand_slug text, brand_name text, logo_url text,
  total integer, pieces jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  with recentes as (
    select p.*, (p.created_at at time zone 'Europe/Paris')::date as jour
    from public.products p
    where p.status = 'published'
      and p.retired_at is null
      and p.a_un_visuel
      and p.created_at > now() - make_interval(days => least(greatest(coalesce(p_jours, 14), 1), 31))
  ),
  drops as (
    select r.*, row_number() over (partition by r.jour, r.brand_id order by r.position nulls last, r.id) as rang,
           count(*) over (partition by r.jour, r.brand_id) as nb
    from recentes r
    join public.brands b on b.id = r.brand_id and b.status = 'published'
    where r.created_at > (
      select min(q.created_at) from public.products q where q.brand_id = r.brand_id
    ) + interval '1 day'
  )
  select d.jour, d.brand_id, b.slug, b.name, b.logo_url, d.nb::int,
    jsonb_agg(jsonb_build_object(
      'id', d.id, 'slug', d.slug, 'name', d.name, 'brand_id', d.brand_id,
      'image_url', d.image_url, 'images', d.images, 'currency', d.currency,
      'price_cents', d.price_cents, 'price_eur_cents', d.price_eur_cents,
      'compare_at_cents', d.compare_at_cents, 'compare_at_eur_cents', d.compare_at_eur_cents,
      'available', d.available
    ) order by d.rang)
  from drops d
  join public.brands b on b.id = d.brand_id
  where d.rang <= least(greatest(coalesce(p_par_drop, 12), 1), 24)
  group by d.jour, d.brand_id, b.slug, b.name, b.logo_url, d.nb
  order by d.jour desc, d.nb desc
  -- shortcut: 60 drops au plus, une page assez longue ; paginer si le fil grossit.
  limit 60;
$$;

grant execute on function public.derniers_drops(integer, integer) to anon, authenticated;
