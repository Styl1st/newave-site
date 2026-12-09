"use server";

import { revalidatePath } from "next/cache";
import { createClient, lireUtilisateur } from "./supabase/server";
import { pastilleMeritee } from "./seuils";
import type { Product } from "./types";

/** Nombre de likes par pièce, pour une liste d'identifiants. */
export async function getLikeCounts(productIds: string[]): Promise<Map<string, number>> {
  const vide = new Map<string, number>();
  if (productIds.length === 0) return vide;

  const supabase = await createClient();
  if (!supabase) return vide;

  const { data } = await supabase
    .from("product_like_counts")
    .select("product_id, likes")
    .in("product_id", productIds);

  return new Map(
    ((data ?? []) as { product_id: string; likes: number }[]).map((r) => [r.product_id, r.likes])
  );
}

/** Les coups de cœur ne comptent que sept jours. */
const DUREE_JOURS = 7;

function depuis(): string {
  const d = new Date();
  d.setDate(d.getDate() - DUREE_JOURS);
  return d.toISOString();
}

/** Les pièces aimées RÉCEMMENT par la personne connectée. */
export async function getMyLikes(productIds: string[]): Promise<Set<string>> {
  const vide = new Set<string>();
  if (productIds.length === 0) return vide;

  const supabase = await createClient();
  if (!supabase) return vide;

  // Une seule vérification par page : voir `lireUtilisateur`.
  const user = await lireUtilisateur();
  if (!user) return vide;

  const { data } = await supabase
    .from("product_likes")
    .select("product_id")
    .eq("user_id", user.id)
    .gt("created_at", depuis())
    .in("product_id", productIds);

  return new Set(((data ?? []) as { product_id: string }[]).map((r) => r.product_id));
}

export async function toggleLike(
  productId: string
): Promise<{ ok: boolean; liked: boolean; reason?: "non-connecte" | "erreur" }> {
  const supabase = await createClient();
  if (!supabase) return { ok: false, liked: false, reason: "erreur" };

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, liked: false, reason: "non-connecte" };

  const { data: existing } = await supabase
    .from("product_likes")
    .select("product_id, created_at")
    .eq("user_id", user.id)
    .eq("product_id", productId)
    .maybeSingle();

  const ligne = existing as { created_at: string } | null;
  const encoreValide = ligne ? new Date(ligne.created_at).toISOString() > depuis() : false;

  // Une ligne expirée n'est pas un like : on la réactive plutôt que
  // de tenter une insertion que la clé primaire refuserait.
  if (ligne && !encoreValide) {
    const { error } = await supabase
      .from("product_likes")
      .update({ created_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("product_id", productId);
    if (error) return { ok: false, liked: false, reason: "erreur" };
    revalidatePath("/populaires");
    return { ok: true, liked: true };
  }

  if (ligne) {
    const { error } = await supabase
      .from("product_likes")
      .delete()
      .eq("user_id", user.id)
      .eq("product_id", productId);
    if (error) return { ok: false, liked: true, reason: "erreur" };
    revalidatePath("/populaires");
    return { ok: true, liked: false };
  }

  const { error } = await supabase
    .from("product_likes")
    .insert({ user_id: user.id, product_id: productId });
  if (error) return { ok: false, liked: false, reason: "erreur" };
  revalidatePath("/populaires");
  return { ok: true, liked: true };
}

/**
 * Le classement des pièces les plus aimées.
 *
 * Deux lectures de la MÊME table, et c'est important : aucun coup de
 * cœur n'est jamais supprimé. « semaine » ne compte que les sept
 * derniers jours — c'est la tendance du moment. « toujours » compte
 * tout depuis le début.
 *
 * La limite est haute et non pas trois : tant qu'une pièce a été
 * aimée, elle a sa place dans le classement. Un podium qui s'arrête à
 * la troisième marche ne donne envie à personne d'être quatrième.
 */
export async function getMostLiked(
  limite = 120,
  periode: "semaine" | "toujours" = "semaine"
): Promise<{ product: Product; likes: number }[]> {
  const supabase = await createClient();
  if (!supabase) return [];

  const { data: counts } = await supabase
    .from(periode === "toujours" ? "product_like_counts_total" : "product_like_counts")
    .select("product_id, likes")
    .order("likes", { ascending: false })
    .limit(limite);

  const rows = (counts ?? []) as { product_id: string; likes: number }[];
  if (rows.length === 0) return [];

  const { data: produits } = await supabase
    .from("products")
    .select("*, brand:brands(id,slug,name)")
    .in("id", rows.map((r) => r.product_id))
    .eq("status", "published");

  const parId = new Map(
    ((produits ?? []) as unknown as Product[]).map((p) => [p.id, p])
  );

  // On garde l'ordre du classement, pas celui de la seconde requête.
  return rows
    .map((r) => ({ product: parId.get(r.product_id), likes: r.likes }))
    .filter((x): x is { product: Product; likes: number } => Boolean(x.product));
}

/**
 * Le total des coups de cœur sur les pièces depuis l'ouverture, plafonné.
 *
 * Il ne sert qu'à une question : le classement des pièces a-t-il passé
 * son seuil ? Voir `SEUIL_PIECES`. On lit donc les `plafond` premières
 * lignes de la vue des totaux, et rien d'autre : chaque ligne compte au
 * moins un cœur (la vue regroupe des cœurs existants), si bien que
 * `plafond` lignes suffisent à répondre oui. Pas besoin de descendre
 * les fiches des pièces pour ça.
 */
export async function getTotalCoupsDeCoeur(plafond: number): Promise<number> {
  const supabase = await createClient();
  if (!supabase) return 0;

  const { data } = await supabase
    .from("product_like_counts_total")
    .select("likes")
    .order("likes", { ascending: false })
    .limit(plafond);

  return ((data ?? []) as { likes: number }[]).reduce((somme, r) => somme + r.likes, 0);
}

/**
 * Les coups de cœur de TOUJOURS, pour des pièces qu'on a déjà en main.
 *
 * C'est la seconde moitié de l'élan : la première, le compte de la
 * fenêtre, vient de `getMostLiked`. Côté marques les deux nombres
 * sortent de la même lecture ; ici les deux fenêtres sont deux vues
 * séparées en base — `product_like_counts` ne compte que sept jours,
 * `product_like_counts_total` compte tout — d'où cette lecture de plus.
 *
 * Elle est bornée aux identifiants déjà classés, jamais à la table
 * entière : on ne demande le total que des cent vingt pièces qu'on
 * s'apprête à afficher.
 */
export async function getTotauxLikes(ids: string[]): Promise<Map<string, number>> {
  const vide = new Map<string, number>();
  if (ids.length === 0) return vide;

  const supabase = await createClient();
  if (!supabase) return vide;

  const { data } = await supabase
    .from("product_like_counts_total")
    .select("product_id, likes")
    .in("product_id", ids);

  const rows = (data ?? []) as { product_id: string; likes: number }[];
  return new Map(rows.map((r) => [r.product_id, r.likes]));
}

/**
 * La place d'une pièce au classement des coups de cœur, ou rien.
 *
 * Une pièce sur le podium ne le savait que depuis la page des
 * classements. Quelqu'un qui arrive par le catalogue ou par un lien
 * partagé ne voyait rien — alors que c'est justement là que
 * l'information a de la valeur : elle dit que d'autres l'ont aimée
 * avant lui.
 *
 * On ne regarde que les premières places. Annoncer « 47ᵉ » ne flatte
 * personne et n'apprend rien ; au-delà d'une dizaine, le classement
 * cesse d'être une distinction pour devenir une liste.
 *
 * ET IL FAUT DES CŒURS POUR ÊTRE DANS LES PREMIÈRES. Sur un site jeune,
 * un seul clic suffisait à décrocher « 2ᵉ coup de cœur de la
 * communauté » : la pastille annonçait une distinction là où il n'y
 * avait qu'une absence de concurrence. Elle attend maintenant que la
 * pièce ait reçu `PASTILLE_COEURS_MIN` cœurs sur la fenêtre qu'elle
 * cite. Voir `lib/seuils`.
 */
export async function getRangDeLaPiece(
  productId: string,
  jusqua = 10
): Promise<{ place: number; likes: number; periode: "semaine" | "toujours" } | null> {
  const supabase = await createClient();
  if (!supabase) return null;

  /*
   * La semaine d'abord, « depuis toujours » ensuite.
   *
   * Une pièce première cette semaine est une actualité ; une pièce
   * première de tous les temps est une référence. Quand les deux sont
   * vraies, la semaine est la plus intéressante à dire — c'est celle
   * qui bouge.
   */
  for (const periode of ["semaine", "toujours"] as const) {
    const { data } = await supabase
      .from(periode === "toujours" ? "product_like_counts_total" : "product_like_counts")
      .select("product_id, likes")
      .order("likes", { ascending: false })
      .limit(jusqua);

    const lignes = (data ?? []) as { product_id: string; likes: number }[];
    const rang = lignes.findIndex((l) => l.product_id === productId);
    // Un classement où tout le monde est à zéro coup de cœur n'en est
    // pas un, et un seul cœur n'en fait pas un non plus : on ne décerne
    // pas une médaille pour une absence.
    if (rang >= 0 && pastilleMeritee(lignes[rang].likes)) {
      return { place: rang + 1, likes: lignes[rang].likes, periode };
    }
  }
  return null;
}

/**
 * Poser ou retirer SON cœur, sans bascule.
 *
 * `toggleLike` inverse l'état : cliquer deux fois retire le cœur. Le swipe
 * a besoin du contraire, un geste sûr : « Je garde » POSE le cœur (ou le
 * rafraîchit s'il était déjà là, la semaine repart de zéro), et
 * « Annuler » le reprend. Un « Je garde » sur une pièce déjà aimée ne doit
 * jamais la désaimer.
 *
 * Pas de `revalidatePath` : appelé à chaque carte, il ferait redemander la
 * page du swipe au serveur à chaque geste. `/populaires` est rendue à la
 * demande, elle voit le cœur au prochain passage.
 */
export async function poserMonCoeur(
  productId: string,
  oui: boolean
): Promise<{ ok: boolean; reason?: "non-connecte" | "erreur" }> {
  const supabase = await createClient();
  if (!supabase) return { ok: false, reason: "erreur" };

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, reason: "non-connecte" };

  const { error } = oui
    ? await supabase
        .from("product_likes")
        .upsert(
          { user_id: user.id, product_id: productId, created_at: new Date().toISOString() },
          { onConflict: "user_id,product_id" }
        )
    : await supabase.from("product_likes").delete().eq("user_id", user.id).eq("product_id", productId);

  return error ? { ok: false, reason: "erreur" } : { ok: true };
}

/**
 * Toutes les pièces aimées par la personne connectée, de la dernière à
 * la première. Sans la fenêtre de sept jours des classements : c'est sa
 * liste à elle, pas une tendance.
 */
export async function getMesPiecesAimees(limite = 240): Promise<Product[]> {
  const supabase = await createClient();
  if (!supabase) return [];
  const user = await lireUtilisateur();
  if (!user) return [];

  const { data: likes } = await supabase
    .from("product_likes")
    .select("product_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(limite);

  const ids = ((likes ?? []) as { product_id: string }[]).map((r) => r.product_id);
  if (ids.length === 0) return [];

  const { data: produits } = await supabase
    .from("products")
    .select("*, brand:brands(id,slug,name)")
    .in("id", ids)
    .eq("status", "published");

  const parId = new Map(((produits ?? []) as unknown as Product[]).map((p) => [p.id, p]));
  return ids.map((id) => parId.get(id)).filter((p): p is Product => Boolean(p));
}
