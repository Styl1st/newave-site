import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createClient } from "./supabase/server";
import { parTranches } from "./stats";
import { createPublicClient } from "./supabase/public";
import { DEMO_BRANDS, DEMO_POSTS, DEMO_PRODUCTS } from "./demo-data";
import { PRODUCT_CATEGORIES } from "./taxonomy";
import { enAvantDabord } from "./en-avant";
import type { Brand, Post, Product, Recherche } from "./types";

/**
 * Chaque fonction interroge Supabase et retombe sur les donnees de
 * demonstration si la base n'est pas configuree. Le site ne tombe
 * donc jamais en panne blanche pendant que tu travailles le design.
 */

const BRAND_REF = "brand:brands(id,slug,name)";

/**
 * CE QUE LA VITRINE AFFICHE VRAIMENT, ET RIEN DE PLUS.
 *
 * `select("*")` ramenait chaque piece entiere : la description, l'url
 * de la boutique, les tailles, l'identifiant Shopify d'origine. Sur
 * treize cents pieces, cela fait quelques megaoctets de JSON que le
 * serveur lit, que Next recopie dans le HTML pour hydrater la grille,
 * et que le navigateur doit relire avant de peindre la moindre ligne.
 * La page paraissait alors longue a afficher ses compteurs : ils sont
 * pourtant ecrits dans le HTML des le depart, mais ils arrivaient
 * derriere deux megaoctets de texte que personne ne lit.
 *
 * La liste ci-dessous est exactement celle que `ProductCard`, `rayonDe`,
 * `discountPercent` et `repartirParMarque` consultent. Y ajouter une
 * colonne est sans danger ; en retirer une casse une tuile, donc on la
 * laisse lisible plutot que courte.
 */
const CHAMPS_VITRINE =
  "id,brand_id,slug,name,price_cents,compare_at_cents,price_eur_cents," +
  "compare_at_eur_cents,currency,image_url,images,categories,available," +
  "retired_at,position,featured";

/**
 * Combien de photos une tuile de vitrine a besoin de connaitre.
 *
 * `VignetteDefilante` feuillette au survol ; personne ne depasse trois
 * ou quatre vues avant de cliquer, et une piece importee en porte
 * parfois quinze. Les suivantes ne seraient jamais regardees, mais
 * elles voyagent quand meme dans le HTML de la page.
 */
const PHOTOS_VITRINE = 4;

/**
 * Une requete qui echoue ne doit pas se transformer en "il n'y a rien".
 * On retombe sur une liste vide pour ne pas casser la page, mais on
 * ecrit la raison dans la console du serveur.
 */
function report(where: string, error: { message: string } | null) {
  if (!error) return;

  /*
   * Certaines erreurs ne viennent pas du site et se cherchent
   * longtemps si le message reste brut.
   *
   * « JWT issued at future » en est le meilleur exemple : le jeton de
   * session porte une date d'émission postérieure à l'heure du serveur
   * qui le vérifie. Rien dans le code ne peut produire cela — c'est
   * l'horloge de la machine qui est désynchronisée. On le dit, plutôt
   * que de laisser chercher dans les requêtes.
   */
  if (/issued at future|iat|clock skew/i.test(error.message)) {
    console.error(
      `[newave] ${where} : ${error.message}\n` +
        "         → L'horloge de cette machine est décalée par rapport à celle de Supabase.\n" +
        "         → Windows : Paramètres › Heure et langue › Synchroniser maintenant.\n" +
        "         → Puis déconnecte-toi et reconnecte-toi pour obtenir un jeton propre."
    );
    return;
  }

  console.error(`[newave] ${where} : ${error.message}`);
}

/**
 * UNE PANNE NE SE MET PAS EN CACHE.
 *
 * `unstable_cache` garde ce que la fonction RENVOIE, y compris un `null`
 * rendu parce que la base a mal répondu. Une seule lecture ratée (une
 * migration en cours, une coupure d'une seconde) laissait donc la
 * vitrine sans filtres et l'annuaire sur les marques de démonstration
 * pendant toute la durée du cache, et même une visite de plus : c'est
 * ce qu'on a vu juste après la migration 34, où la colonne de filtres
 * de `/pieces` est restée vide alors que la base répondait déjà.
 *
 * Une exception, elle, ne se met pas en cache. Les lectures gardées en
 * mémoire LÈVENT donc celle-ci quand la base répond mal, et les
 * fonctions exportées la rattrapent pour retomber sur leur repli
 * habituel. La visite suivante réessaie pour de bon.
 */
class LectureRatee extends Error {}

/* ---------------- marques ---------------- */

/**
 * L'annuaire, avec une minute de mémoire.
 *
 * La page reste rendue à la demande, et il le faut : elle affiche les
 * favoris de la personne connectée, donc la mettre en cache reviendrait
 * à servir les favoris de quelqu'un d'autre. C'est la REQUÊTE qu'on
 * garde, pas la page.
 *
 * Le gain est réel : la liste des marques est identique pour tout le
 * monde et ne change que quand tu publies quelque chose. Sans ce cache,
 * chaque visite rouvrait la même interrogation de la base. Avec, la
 * première la paie et les suivantes sont servies aussitôt.
 *
 * Une minute, parce qu'une marque publiée doit apparaître vite. Le
 * cache est de toute façon vidé à chaque publication, par les appels à
 * revalidatePath("/marques") des actions d'administration.
 *
 * ATTENTION au client utilisé ici, c'est le client PUBLIC et non le
 * client habituel. Ce dernier lit les cookies de la requête, ce que
 * Next.js interdit à l'intérieur d'un cache — et à juste titre : un
 * résultat calculé pour quelqu'un finirait resservi à tout le monde.
 * L'oubli faisait tomber l'accueil et l'annuaire sur la page d'erreur.
 */
const lireLAnnuaire = unstable_cache(
  async (): Promise<Brand[] | null> => {
    const supabase = createPublicClient();
    if (!supabase) return null;

    const { data, error } = await supabase
      .from("brands")
      .select("*")
      .eq("status", "published")
      .order("featured", { ascending: false })
      .order("published_at", { ascending: false });

    report("annuaire des marques", error);
    if (error || !data) throw new LectureRatee("annuaire des marques");

    /*
     * « CE QUE VEND LA MARQUE » N'EST PLUS LU ICI.
     *
     * `tags_des_marques` (migration 34) comptait les tags de toutes les
     * pièces du catalogue, marque par marque, à chaque relecture de
     * l'annuaire. Il ne servait plus qu'au filtre « Vend », parti quand
     * le panneau s'est réduit aux styles ; et sur vingt-six mille pièces
     * il dépassait les trois secondes que l'API accorde, d'où le
     * « canceling statement due to statement timeout » qui remontait à
     * chaque page (l'en-tête lit l'annuaire pour « en ce moment »).
     * La fonction reste en base ; plus personne ne l'appelle.
     */
    return data as Brand[];
  },
  ["annuaire-marques"],
  { revalidate: 60, tags: ["marques"] }
);

export async function getBrands(): Promise<Brand[]> {
  try {
    return (await lireLAnnuaire()) ?? DEMO_BRANDS;
  } catch {
    return DEMO_BRANDS;
  }
}

/**
 * Les quatre catégories les mieux fournies, pour « en ce moment ».
 *
 * LE POP-UP DE LA BARRE LES DEMANDE SUR CHAQUE PAGE, d'où ce cache
 * séparé. L'annuaire entier est déjà gardé une minute, mais c'est une
 * liste de cent trente-six fiches complètes : la relire à chaque en-tête
 * pour en tirer quatre mots reviendrait à sortir un carton d'archives
 * pour lire une étiquette. Celui-ci ne garde que les quatre mots.
 *
 * Cinq minutes, et le même marqueur que l'annuaire : une marque publiée
 * vide les deux ensemble.
 */
const lireLesCategoriesEnVue = unstable_cache(
  async (): Promise<string[]> => {
    const marques = (await lireLAnnuaire()) ?? DEMO_BRANDS;

    const comptes = new Map<string, number>();
    for (const b of marques) {
      for (const c of b.categories ?? []) comptes.set(c, (comptes.get(c) ?? 0) + 1);
    }

    return [...comptes.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([categorie]) => categorie);
  },
  ["categories-en-vue"],
  { revalidate: 300, tags: ["marques"] }
);

export async function categoriesEnVue(): Promise<string[]> {
  /* L'annuaire a pu lever `LectureRatee` : pas de raccourcis cette
     fois-ci, plutôt que ceux des marques de démonstration gardés cinq
     minutes. */
  try {
    return await lireLesCategoriesEnVue();
  } catch {
    return [];
  }
}

/*
 * Mémorisée le temps d'une requête : la marque et son nom sont lus par
 * `generateMetadata` (le titre de l'onglet) ET par la page. Sans
 * `cache`, la même ligne partait deux fois vers Supabase.
 */
export const getBrand = cache(async (slug: string): Promise<Brand | null> => {
  const supabase = await createClient();
  if (!supabase) return DEMO_BRANDS.find((b) => b.slug === slug) ?? null;

  const { data, error } = await supabase
    .from("brands")
    .select("*")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();

  if (error) return DEMO_BRANDS.find((b) => b.slug === slug) ?? null;
  return (data as Brand) ?? null;
});

/**
 * La fiche d'une marque non publiée, pour son aperçu.
 *
 * Aucune vérification de droits ici, et c'est volontaire : la requête
 * ne filtre pas sur le statut, donc ce sont les règles RLS qui
 * tranchent. Un visiteur reçoit null, un gérant reçoit sa marque, un
 * admin reçoit tout. La sécurité est en base, pas dans ce fichier.
 */
export async function getBrandBrouillon(slug: string): Promise<Brand | null> {
  const supabase = await createClient();
  if (!supabase) return null;

  const { data } = await supabase
    .from("brands")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  return (data as Brand) ?? null;
}

/* ---------------- pieces ---------------- */

export async function getProductsByBrand(brandId: string): Promise<Product[]> {
  const supabase = await createClient();
  if (!supabase) return DEMO_PRODUCTS.filter((p) => p.brand_id === brandId);

  /*
   * PAR TRANCHES, PARCE QUE POSTGREST S'ARRÊTE À MILLE LIGNES SANS LE
   * DIRE. C'est le plafond `max-rows` de Supabase, déjà décrit en long
   * dans `stats.ts` — et déjà payé deux fois, sur les pages vues puis
   * sur les statistiques d'une marque. Il frappe ici pour la même
   * raison : une boutique qui importe onze cents pièces en recevait
   * mille, sans erreur ni avertissement, et son catalogue annonçait
   * « Tout 1000 ». Un compte rond de mille est la signature du
   * plafond, jamais un vrai total.
   *
   * L'ORDRE PORTE UN SECOND CRITÈRE, ET IL N'EST PAS DÉCORATIF. Deux
   * tranches ne se suivent que si la base rend les lignes dans le même
   * ordre à chaque appel. `position` ne suffit pas : elle peut être
   * nulle, ou répétée sur un catalogue importé deux fois, et les
   * lignes à égalité se rangent alors comme la base veut — deux
   * tranches successives se recouvrent, et une pièce apparaît en
   * double pendant qu'une autre disparaît. `id` tranche toujours.
   */
  /* `parTranches` ne regarde que les lignes : on retient l'erreur au
     passage pour ne pas perdre le message dans la console du serveur,
     qui est la seule chose qui distingue « aucune pièce » d'une lecture
     qui a échoué. */
  let echec: { message: string } | null = null;
  const data = await parTranches<Product>((de, a) =>
    supabase
      .from("products")
      .select("*")
      .eq("brand_id", brandId)
      .eq("status", "published")
      .order("position", { ascending: true })
      .order("id", { ascending: true })
      .range(de, a)
      .then((res) => {
        if (res.error) echec = res.error;
        return res;
      })
  );

  report("pièces de la marque", echec);

  /*
   * Ce qui est encore en vente d'abord, ce qui a été retiré ensuite.
   *
   * Ce tri se fait ici, et non dans la requête, à dessein. Demander à
   * la base de trier sur `retired_at` la rend obligatoire : tant que la
   * migration correspondante n'est pas passée, la requête entière
   * échoue et la marque paraît n'avoir aucune pièce. Un simple ordre
   * d'affichage ne mérite pas de faire tomber toute une page.
   *
   * `select("*")` ramène la colonne quand elle existe ; sinon la valeur
   * est absente, tout est considéré comme en vente, et l'ordre reste
   * celui des positions. Le site fonctionne avant comme après.
   */
  /*
   * Ce que la boutique a déclaré (`rangement_boutique`) ne sert qu'à
   * reclasser. `select("*")` le ramène, et la page de la marque passe
   * ses pièces à un composant client : on le retire ici, sinon il
   * partirait dans le HTML de chaque pièce pour rien.
   */
  for (const piece of data) delete (piece as { rangement_boutique?: unknown }).rangement_boutique;

  /*
   * Puis, parmi ce qui est en vente, les pièces que la marque a mises en
   * avant (au plus quatre, voir `lib/en-avant`). C'est le seul endroit où
   * elle choisit ce qu'on voit en premier chez elle : sans ce tri, la case
   * « Mettre en avant » ne faisait rien. Le tri est stable : le reste
   * garde l'ordre de la boutique.
   */
  return [
    ...enAvantDabord(data.filter((p) => !p.retired_at)),
    ...data.filter((p) => p.retired_at),
  ];
}

/**
 * La vitrine : des pièces de toutes les marques, mélangées.
 *
 * ON PREND QUELQUES PIÈCES DE CHAQUE MARQUE, ET SURTOUT PAS LES PLUS
 * RÉCENTES.
 *
 * C'est ce qu'on faisait, et c'était le bug : les quatre cents pièces
 * les plus récentes. Or un catalogue s'importe d'un bloc, marque par
 * marque. Les quatre cents dernières arrivées, ce sont donc les pièces
 * des trois ou quatre marques importées en dernier, et rien d'autre.
 * Le mélange qui suit avait beau être irréprochable, il ne pouvait
 * mélanger que ces trois marques-là : on tombait sur les mêmes en
 * boucle.
 *
 * `position` est le rang d'une pièce DANS SA MARQUE, à partir de zéro.
 * Demander les rangs inférieurs à dix, c'est donc demander au plus dix
 * pièces à chacune, quelle que soit la taille de son catalogue, et
 * toutes les marques sont servies dans la même requête. Une boutique de
 * six pièces pèse alors autant qu'une de six cents.
 *
 * L'ordre visible est retiré au sort ensuite : voir `repartirParMarque`.
 *
 * Les pièces retirées de la boutique sont écartées : leur fiche reste
 * consultable parce qu'elle porte des coups de cœur, mais une vitrine
 * qui propose ce qui ne se vend plus n'a aucun intérêt.
 */
const lireLaVitrine = unstable_cache(
  async (parMarque: number): Promise<Product[] | null> => {
    /* Le client PUBLIC, et non le client habituel : ce dernier lit les
       cookies, ce que Next interdit dans un cache. Même raison que pour
       l'annuaire et pour les comptes du catalogue. Et c'est sans perte
       ici : la vitrine ne montre que des pièces publiées, qui sont
       publiques au sens des règles de la base. */
    const supabase = createPublicClient();
    if (!supabase) return null;

    /*
     * ⚠️ `.limit(1500)` NE SUFFISAIT PAS, ET IL ÉTAIT MÊME TROMPEUR.
     *
     * PostgREST s'arrête à mille lignes quoi qu'on demande (le plafond
     * `max-rows`, décrit en long dans `stats.ts`) : une limite écrite à
     * mille cinq cents n'a jamais rendu plus de mille. Avec cent trente-
     * six marques et dix pièces chacune, la vitrine en visait treize cent
     * soixante et en recevait mille — et surtout, sans `order`, ces mille
     * lignes sont celles que la base a sous la main, donc les plus
     * ANCIENNES. Les marques importées en dernier n'apparaissaient plus
     * du tout : très exactement le défaut que `position` était venue
     * corriger, revenu par une autre porte.
     *
     * On demande donc par tranches jusqu'au plafond, qui reste ce qu'il
     * était : une sécurité, pas un critère de choix. Personne ne descend
     * dix mille vignettes, et les envoyer coûterait à chaque visite ce
     * qu'on met des semaines à économiser ailleurs.
     *
     * L'ordre sert au découpage, pas à l'affichage : `repartirParMarque`
     * rebat tout de suite après. Il doit être TOTAL — `brand_id` et
     * `position` se répètent, `id` tranche — sinon deux tranches se
     * recouvrent et une pièce sort en double pendant qu'une autre
     * disparaît.
     */
    const PLAFOND = 1500;
    const TRANCHE = 1000;

    const lireLesPremieres = async () => {
      const premieres: Product[] = [];
      for (let de = 0; de < PLAFOND; de += TRANCHE) {
        const { data, error } = await supabase
          .from("products")
          .select(`${CHAMPS_VITRINE}, ${BRAND_REF}`)
          .eq("status", "published")
          .is("retired_at", null)
          .lt("position", parMarque)
          .order("brand_id", { ascending: true })
          .order("position", { ascending: true })
          .order("id", { ascending: true })
          .range(de, Math.min(de + TRANCHE, PLAFOND) - 1);

        report("vitrine", error);
        if (error) throw new LectureRatee("vitrine");
        if (!data?.length) break;

        premieres.push(...(data as unknown as Product[]));
        if (data.length < TRANCHE) break;
      }
      return premieres;
    };

    /*
     * PLUS LES PIÈCES MISES EN AVANT QUI SONT LOIN DANS LEUR BOUTIQUE.
     *
     * Une marque choisit au plus quatre pièces (voir `lib/en-avant`), et
     * `repartirParMarque` les sert en premier. Celles qui ont un petit
     * rang sont déjà dans la première lecture ; on va chercher les
     * autres à part.
     *
     * DEUX LECTURES ET NON UN `or`. Écrit `position < 10 OU en avant`,
     * le filtre ne passe plus par aucun index : mesuré sur la vraie
     * base, la requête tombait sur le délai de trois secondes à chaque
     * fois. Séparées, la première garde son index et la seconde a le
     * sien (migration 43), et elles partent en même temps.
     *
     * Une panne de cette seconde lecture ne prive pas la vitrine : on
     * s'en passe, comme avant que la mise en avant existe.
     */
    const lireLesEnAvant = async () => {
      const { data, error } = await supabase
        .from("products")
        .select(`${CHAMPS_VITRINE}, ${BRAND_REF}`)
        .eq("status", "published")
        .is("retired_at", null)
        .eq("featured", true)
        .gte("position", parMarque)
        .order("id", { ascending: true })
        .limit(TRANCHE);
      report("vitrine, pièces en avant", error);
      return error || !data ? [] : (data as unknown as Product[]);
    };

    const [premieres, enAvant] = await Promise.all([lireLesPremieres(), lireLesEnAvant()]);
    const tout = [...premieres, ...enAvant];

    /* Les photos au-delà de la quatrième ne seront jamais regardées et
       pèsent pourtant dans le HTML de la page. Voir `PHOTOS_VITRINE`. */
    for (const piece of tout) {
      if (piece.images?.length > PHOTOS_VITRINE) {
        piece.images = piece.images.slice(0, PHOTOS_VITRINE);
      }
    }

    return tout;
  },
  ["vitrine"],
  /*
   * LA VITRINE EST LA MÊME POUR TOUT LE MONDE, ELLE N'A DONC AUCUNE
   * RAISON D'ÊTRE RELUE À CHAQUE VISITE.
   *
   * La page reste rendue à la demande — l'ordre est retiré au sort à
   * chaque fois, et c'est `repartirParMarque` qui s'en charge, APRÈS ce
   * cache. Ce qu'on garde, c'est la lecture : treize cents lignes
   * ramenées de Supabase, soit l'essentiel du temps d'attente avant que
   * la page ne commence à s'écrire. La première visite la paie, les
   * suivantes sont servies aussitôt, et l'ordre change quand même.
   *
   * Cinq minutes, et la même étiquette `pieces` que les comptes : une
   * publication vide les deux d'un coup.
   */
  { revalidate: 300, tags: ["pieces"] }
);

/* ---------------- la vitrine, page par page ---------------- */

/** Ce que la colonne de filtres et le champ ont posé. */
export type FiltresVitrine = {
  q?: string;
  rayons?: string[];
  /** Les tags fins cochés : Hoodies, Bombers… Voir `lib/tags`. */
  tags?: string[];
  /** La taille, XS à XXL, ramenée par `taille_normalisee` (migration 35). */
  tailles?: string[];
  /** Les couleurs cochées, en clés de `lib/couleurs` (migration 51). Une suffit. */
  couleurs?: string[];
  marque?: string | null;
  /** En centimes d'euro. `null` de chaque côté tant qu'on n'a rien bougé. */
  prixMin?: number | null;
  prixMax?: number | null;
  stock?: boolean;
  promo?: boolean;
  tri?: "hasard" | "croissant" | "decroissant";
};

export type PageDeVitrine = {
  pieces: Product[];
  /** Ce que les filtres retiennent EN TOUT, avant le découpage. */
  total: number;
};

/**
 * UNE PAGE DE LA VITRINE, FILTRÉE ET TRIÉE PAR POSTGRES.
 *
 * C'est le renversement de la page des pièces. Elle descendait un
 * échantillon — dix pièces par marque, plafonné à mille cinq cents
 * lignes, douze cent trente sur les vingt-six mille du site — et
 * filtrait, triait, comptait et découpait cet échantillon en
 * JavaScript. Le pied annonçait donc « 24 sur 1 230 » et les
 * vingt-cinq mille autres pièces n'étaient atteignables que marque par
 * marque.
 *
 * Ici, la base fait tout et la page ne reçoit que les vingt-quatre
 * pièces qu'elle affiche. Le site devient entièrement parcourable, et
 * la page est plus légère qu'avant.
 *
 * LA GRAINE EST LE POINT DÉLICAT. L'ordre « au hasard » alterne les
 * marques et doit rester le MÊME d'une page à la suivante, sinon une
 * pièce sort deux fois et une autre jamais. Elle est donc tirée une
 * fois par visite, côté page, et redonnée à chaque appel. Voir
 * `vitrine`, migration 33.
 *
 * Aucun cache : la graine change à chaque visite, une entrée par
 * visiteur ne servirait jamais deux fois. C'est la base qui travaille,
 * sur un tri de vingt-six mille lignes, ce qu'elle fait en quelques
 * dizaines de millisecondes.
 */
export async function lireUnePageDeVitrine(
  graine: string,
  filtres: FiltresVitrine = {},
  depuis = 0,
  combien = 24
): Promise<PageDeVitrine | null> {
  const supabase = createPublicClient();
  /* BANC */
  if (!supabase && process.env.NEWAVE_BANC === "1") {
    const q = filtres.q?.trim().toLowerCase();
    const toutes = DEMO_PRODUCTS.filter((p) => p.image_url && (!q || p.name.toLowerCase().includes(q)));
    const melange = toutes
      .map((p, i) => ({ p, k: (i * 2654435761) % 9973 }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.p);
    await new Promise((r) => setTimeout(r, 120));
    return { total: melange.length, pieces: melange.slice(depuis, depuis + combien) };
  }
  if (!supabase) return null;

  const { data, error } = await supabase.rpc("vitrine", {
    p_graine: graine,
    p_taxonomie: [...PRODUCT_CATEGORIES],
    p_rayons: filtres.rayons?.length ? filtres.rayons : null,
    /*
     * PASSÉ SEULEMENT QUAND IL SERT. L'API choisit la fonction d'après
     * les noms d'arguments : tant que la migration 34 n'est pas
     * passée, envoyer `p_tags` ferait échouer TOUTE la vitrine, filtre
     * ou pas. Sans lui, l'ancienne fonction répond comme avant.
     */
    ...(filtres.tags?.length ? { p_tags: filtres.tags } : {}),
    // Même raison, pour la migration 35.
    ...(filtres.tailles?.length ? { p_tailles: filtres.tailles } : {}),
    // Même raison, pour la migration 51 : sans couleur cochée, la base
    // d'avant répond comme avant.
    ...(filtres.couleurs?.length ? { p_couleurs: filtres.couleurs } : {}),
    p_marque: filtres.marque ?? null,
    p_prix_min: filtres.prixMin ?? null,
    p_prix_max: filtres.prixMax ?? null,
    p_stock: Boolean(filtres.stock),
    p_promo: Boolean(filtres.promo),
    p_q: filtres.q?.trim() || null,
    p_tri: filtres.tri ?? "hasard",
    p_depuis: depuis,
    p_combien: combien,
  });

  report("une page de vitrine", error);
  if (error || !data) return null;

  /*
   * `rang` ET NON `position`, et ce n'est pas un caprice de nommage.
   * `POSITION` est un mot-clé de Postgres — `position(sous_chaine in
   * chaine)` — et `returns table` déclare ses colonnes comme des
   * paramètres de sortie, où le mot est refusé. La fonction rend donc
   * `rang`, et c'est ici qu'il redevient le `position` de la pièce.
   */
  type Ligne = Omit<Product, "brand" | "position"> & {
    total: number;
    rang: number;
    brand_slug: string;
    brand_name: string;
  };
  const lignes = data as unknown as Ligne[];

  /* `total` est répété sur chaque ligne par le `count(*) over ()` de la
     fonction. Aucune ligne, aucun total : c'est bien zéro, et non une
     panne — la fonction ne rend rien quand les filtres ne retiennent
     rien. */
  const total = lignes[0]?.total ?? 0;

  return {
    total,
    pieces: lignes.map((ligne) => {
      const { rang, brand_slug, brand_name, ...piece } = ligne;

      /* `total` voyage sur CHAQUE ligne — c'est la nature d'un
         `count(*) over ()` — et il est déjà lu au-dessus. Le laisser
         dans l'objet enverrait le même nombre vingt-quatre fois dans la
         réponse et donnerait une pièce qui porte un champ qui ne lui
         appartient pas. Un `_t` inutilisé dans la déstructuration
         aurait fait la même chose en apparence, et aurait surtout fait
         échouer le `build` sur `no-unused-vars` — ce qu'il a fait. */
      delete (piece as { total?: number }).total;

      return {
        ...piece,
        position: rang,
        brand: { id: piece.brand_id, slug: brand_slug, name: brand_name },
      };
    }) as Product[],
  };
}

export async function getVitrine(parMarque = 10): Promise<Product[]> {
  /* Le repli sur les données de démonstration reste réservé à l'absence
     de base et à l'erreur de lecture — `null`. Un catalogue vide n'est
     pas une panne : on rend une liste vide, et la page dit qu'il n'y a
     rien. */
  try {
    return (await lireLaVitrine(parMarque)) ?? DEMO_PRODUCTS;
  } catch {
    return DEMO_PRODUCTS;
  }
}

/** Ce que le catalogue contient, sans qu'aucune pièce ne descende. */
export type CompteDuCatalogue = {
  /** Pièces publiées, en vente, de marques publiées. */
  pieces: number;
  marques: number;
  /** Par rayon, dans l'ordre de la taxonomie, « Autres » en dernier. */
  rayons: { rayon: string; total: number }[];
  /**
   * Par tag fin, avec le rayon des pièces qui le portent. Absent avant
   * la migration 34 : la section « Type » de la vitrine ne s'affiche
   * alors pas.
   */
  tags?: { rayon: string | null; tag: string; total: number }[];
  /**
   * Les tailles en stock (XS à XXL), par rayon. Absent avant la
   * migration 35 : la section « Taille » ne s'affiche pas.
   */
  tailles?: { rayon: string | null; taille: string; total: number }[];
  /**
   * Chaque marque publiée et son compte de pièces, zéro compris.
   *
   * C'est la liste qui nourrit le filtre « Marque » de la vitrine, et
   * c'est la RAISON pour laquelle elle existe : ce filtre comptait les
   * marques présentes dans la vitrine — 133 — pendant que l'en-tête
   * annonçait les marques publiées — 141. Les deux nombres étaient
   * justes et la page avait l'air de se contredire. `marques`, juste
   * au-dessus, est maintenant la longueur de cette liste : les deux ne
   * peuvent plus diverger.
   *
   * Absente si la migration 32 n'est pas passée : voir plus bas, la
   * lecture retombe alors sur l'ancien comptage.
   */
  marquesListe?: { slug: string; nom: string; total: number }[];
  /**
   * Les couleurs, par rayon (migration 51). Absentes tant que la
   * migration n'est pas passée ou que rien n'est lu : le filtre ne
   * s'affiche pas.
   */
  couleurs?: { rayon: string | null; couleur: string; total: number }[];
  /**
   * De quoi graduer le rail de prix et décider des deux cases d'état.
   *
   * Ils se calculaient sur les pièces descendues avec la page. Depuis
   * que la page n'en descend plus que vingt-quatre, il n'y a plus rien
   * à calculer sur place : un rail gradué sur vingt-quatre prix ne
   * couvre pas le catalogue. Voir `vitrine_bornes`, migration 33.
   */
  prix?: { min: number; max: number };
  etats?: { ruptures: boolean; promos: boolean };
};

/**
 * LES VRAIS NOMBRES DU CATALOGUE, COMPTÉS PAR POSTGRES.
 *
 * La vitrine ne montre que dix pièces par marque : `pieces.length` y
 * répond « 983 » sur un site qui en porte des milliers, et le chiffre
 * se lit comme un compteur en panne. Il ne peut pas se corriger en
 * rapatriant plus de lignes — PostgREST s'arrête à mille, et personne
 * ne veut télécharger vingt mille pièces pour en afficher trente.
 *
 * On demande donc le comptage à la base. Le total des marques est un
 * `count: "exact", head: true` ordinaire ; celui des rayons passe par
 * une fonction SQL, parce qu'une pièce peut porter deux rayons et que
 * le site n'en retient qu'un — le premier. Huit comptages séparés la
 * compteraient deux fois. Voir `migration-31.sql`, qui explique le
 * détail, et `rayonDe` pour la règle qu'elle reproduit.
 *
 * ⚠️ LA LISTE DES RAYONS PART D'ICI. La fonction SQL n'en connaît
 * aucune : elle reçoit `PRODUCT_CATEGORIES` en argument. C'est ce qui
 * garantit qu'un rayon ajouté à la taxonomie sera compté le jour même,
 * sans migration.
 *
 * Le client PUBLIC, et non le client habituel : ce dernier lit les
 * cookies, ce que Next interdit dans un cache. Même raison que pour
 * l'annuaire, un peu plus haut.
 */
/**
 * LA FORME DES PRIX, POUR LE RAIL DE LA VITRINE.
 *
 * Le nombre de pièces par tranche de prix, pour les filtres posés SAUF
 * le prix : c'est le catalogue qu'on découpe, il ne doit pas se
 * découper avec. `tranches + 1` cases, la dernière comptant tout ce
 * qui dépasse le rail. Voir `histogramme_vitrine`, migration 47.
 *
 * `null` quand la base ne répond pas ou que la migration n'est pas
 * passée : le volet montre alors son rail sans les barres.
 */
export async function lireHistogrammeDeVitrine(
  filtres: Omit<FiltresVitrine, "prixMin" | "prixMax" | "tri">,
  bas: number,
  pas: number,
  tranches: number
): Promise<number[] | null> {
  const supabase = createPublicClient();
  if (!supabase) return null;

  const { data, error } = await supabase.rpc("histogramme_vitrine", {
    p_taxonomie: [...PRODUCT_CATEGORIES],
    p_rayons: filtres.rayons?.length ? filtres.rayons : null,
    p_tags: filtres.tags?.length ? filtres.tags : null,
    p_tailles: filtres.tailles?.length ? filtres.tailles : null,
    ...(filtres.couleurs?.length ? { p_couleurs: filtres.couleurs } : {}),
    p_marque: filtres.marque ?? null,
    p_stock: Boolean(filtres.stock),
    p_promo: Boolean(filtres.promo),
    p_q: filtres.q?.trim() || null,
    p_bas: bas,
    p_pas: pas,
    p_tranches: tranches,
  });

  if (error || !Array.isArray(data)) {
    if (error) console.error("[newave] histogramme de la vitrine :", error.message);
    return null;
  }
  return (data as unknown[]).map((n) => Number(n) || 0);
}

/** Ce que rend `comptes_du_catalogue` (migration 46). */
type ComptesEnUnPassage = {
  rayons: { rayon: string | null; total: number }[];
  tags: { rayon: string | null; tag: string; total: number }[];
  tailles: { rayon: string | null; taille: string; total: number }[];
  couleurs?: { rayon: string | null; couleur: string; total: number }[];
  bornes: {
    prix_min: number | null;
    prix_max: number | null;
    a_des_ruptures: boolean | null;
    a_des_promos: boolean | null;
  } | null;
  marques: { slug: string; nom: string; total: number }[];
};

/**
 * La fonction n'existe pas encore dans la base : la migration n'est pas
 * passée. PostgREST répond PGRST202 (absente de son schéma), Postgres
 * 42883 s'il est interrogé directement.
 */
function fonctionAbsente(error: { code?: string } | null): boolean {
  return error?.code === "PGRST202" || error?.code === "42883";
}

/** Les comptes bruts, mis en forme pour le site. Commun aux deux lectures. */
function mettreEnForme(
  lignes: { rayon: string | null; total: number }[],
  marquesListe: { slug: string; nom: string; total: number }[] | undefined,
  marquesPubliees: number | null,
  parTag: { rayon: string | null; tag: string; total: number }[] | undefined,
  parTaille: { rayon: string | null; taille: string; total: number }[] | undefined,
  brut: ComptesEnUnPassage["bornes"] | undefined
): CompteDuCatalogue {
  /* `rayon` vaut NULL pour une pièce qui ne porte aucun rayon connu.
     Le nom « Autres » reste du côté du site : la base compte, elle ne
     nomme pas. C'est aussi ce que fait `compterLesRayons`. */
  const parRayon = new Map<string, number>();
  for (const l of lignes) {
    const cle = l.rayon ?? "Autres";
    parRayon.set(cle, (parRayon.get(cle) ?? 0) + l.total);
  }

  const ordre = [...PRODUCT_CATEGORIES, "Autres"];

  return {
    pieces: lignes.reduce((n, l) => n + l.total, 0),
    /* La longueur de la liste QUAND ON L'A, et le comptage direct
       sinon. Les deux donnent le même nombre — `compter_les_marques`
       rend toutes les marques publiées, zéro pièce compris — mais
       passer par la liste garantit que l'en-tête et le filtre disent
       exactement la même chose, sans qu'on ait à s'en souvenir. */
    marques: marquesListe?.length ?? marquesPubliees ?? 0,
    rayons: ordre
      .filter((r) => parRayon.has(r))
      .map((rayon) => ({ rayon, total: parRayon.get(rayon) ?? 0 })),
    marquesListe,
    tags: parTag,
    tailles: parTaille,
    prix:
      brut && brut.prix_min !== null && brut.prix_max !== null && brut.prix_max > brut.prix_min
        ? { min: brut.prix_min, max: brut.prix_max }
        : undefined,
    etats: brut
      ? { ruptures: Boolean(brut.a_des_ruptures), promos: Boolean(brut.a_des_promos) }
      : undefined,
  };
}

/**
 * LES CINQ COMPTES EN UNE SEULE LECTURE DE LA TABLE.
 *
 * Ils partaient en cinq requêtes simultanées, qui relisaient chacune
 * toute la table `products` et se disputaient la base : 1,4 s en
 * moyenne chacune, jusqu'à 2,99 s, et l'API coupe à trois. D'où le
 * « canceling statement due to statement timeout » dans la console.
 * Une seule fonction fait maintenant le travail en un passage (voir
 * `migration-46.sql`, qui donne les mesures).
 *
 * `null` : la migration n'est pas passée, on prend l'ancien chemin.
 * Toute AUTRE erreur remonte telle quelle : relancer alors les cinq
 * comptages d'avant, c'est ajouter de la charge à une base qui vient
 * justement de couper faute de temps.
 */
async function comptesEnUnPassage(
  supabase: NonNullable<ReturnType<typeof createPublicClient>>
): Promise<CompteDuCatalogue | null> {
  const { data, error } = await supabase.rpc("comptes_du_catalogue", {
    p_taxonomie: [...PRODUCT_CATEGORIES],
  });
  if (fonctionAbsente(error)) return null;
  report("comptes du catalogue", error);
  if (error || !data) throw new LectureRatee("comptes du catalogue");

  const c = data as ComptesEnUnPassage;
  return {
    ...mettreEnForme(c.rayons ?? [], c.marques, null, c.tags, c.tailles, c.bornes),
    couleurs: c.couleurs,
  };
}

const lireLesComptes = unstable_cache(
  async (): Promise<CompteDuCatalogue | null> => {
    const supabase = createPublicClient();
    if (!supabase) return null;

    const enUn = await comptesEnUnPassage(supabase);
    if (enUn) return enUn;

    /* L'ANCIEN CHEMIN, tant que la migration 46 n'est pas passée. */
    const [rayons, marques, parMarque, bornes, tags, tailles] = await Promise.all([
      supabase.rpc("compter_les_rayons", { p_rayons: [...PRODUCT_CATEGORIES] }),
      supabase
        .from("brands")
        .select("id", { count: "exact", head: true })
        .eq("status", "published"),
      supabase.rpc("compter_les_marques"),
      supabase.rpc("vitrine_bornes"),
      supabase.rpc("compter_les_tags", { p_taxonomie: [...PRODUCT_CATEGORIES] }),
      supabase.rpc("compter_les_tailles", { p_taxonomie: [...PRODUCT_CATEGORIES] }),
    ]);

    report("comptes du catalogue", rayons.error);
    if (rayons.error || !rayons.data) throw new LectureRatee("comptes du catalogue");

    /*
     * LA LISTE PAR MARQUE EST FACULTATIVE, ET C'EST VOLONTAIRE.
     *
     * Le code part en ligne avant la migration : entre les deux, la
     * fonction `compter_les_marques` n'existe pas encore et l'appel
     * répond « fonction inconnue ». Faire tomber toute la page pour
     * cela serait absurde — on n'y perd que le compte détaillé, et le
     * site sait très bien s'en passer : il retombe sur le comptage
     * qu'il faisait avant, à partir de la vitrine. L'erreur est dite
     * dans la console du serveur, pas à la figure du visiteur.
     */
    /* Facultatives au même titre que la liste par marque : tant que la
       migration 33 n'est pas passée, la fonction n'existe pas, le rail
       de prix reste masqué et le reste de la page fonctionne. */
    report("bornes de la vitrine", bornes.error);
    const brut = (bornes.data as
      | {
          prix_min: number | null;
          prix_max: number | null;
          a_des_ruptures: boolean | null;
          a_des_promos: boolean | null;
        }[]
      | null)?.[0];

    report("comptes par marque", parMarque.error);
    const marquesListe =
      !parMarque.error && parMarque.data
        ? (parMarque.data as { slug: string; nom: string; total: number }[])
        : undefined;

    const lignes = rayons.data as { rayon: string | null; total: number }[];

    /* Les tags fins. Si la migration 34 manque, on le note et la vitrine
       se passe simplement de la section « Type ». */
    report("comptes des tags", tags.error);
    const parTag = tags.error
      ? undefined
      : ((tags.data as { rayon: string | null; tag: string; total: number }[] | null) ?? []);

    report("comptes des tailles", tailles.error);
    const parTaille = tailles.error
      ? undefined
      : ((tailles.data as { rayon: string | null; taille: string; total: number }[] | null) ?? []);

    return mettreEnForme(lignes, marquesListe, marques.count, parTag, parTaille, brut);
  },
  ["comptes-catalogue"],
  /* Cinq minutes : un catalogue ne bouge qu'à l'import, et ces trois
     nombres n'ont pas besoin d'être à la seconde. C'est autant de
     comptages que la base ne refait pas à chaque visite. */
  { revalidate: 300, tags: ["pieces"] }
);

/**
 * Combien de pièces le site porte vraiment, et dans quels rayons.
 *
 * `null` quand la base n'est pas configurée ou que la lecture échoue :
 * la page retombe alors sur ce qu'elle a sous la main, plutôt que
 * d'afficher zéro.
 */
export async function compterLeCatalogue(): Promise<CompteDuCatalogue | null> {
  try {
    return await lireLesComptes();
  } catch {
    return null;
  }
}

/**
 * Toutes les pieces, marques confondues.
 * Gardee pour le jour ou tu voudras un inventaire complet.
 */
export async function getProducts(): Promise<Product[]> {
  const supabase = await createClient();
  if (!supabase) return DEMO_PRODUCTS;

  const { data, error } = await supabase
    .from("products")
    .select(`*, ${BRAND_REF}`)
    .eq("status", "published")
    .order("featured", { ascending: false })
    .order("created_at", { ascending: false });

  if (error || !data) return DEMO_PRODUCTS;
  return data as unknown as Product[];
}

/**
 * Une piece precise, par son adresse au sein d'une marque.
 *
 * Mémorisée le temps d'une requête : la pièce et sa marque sont lues par
 * `generateMetadata` (le titre de l'onglet) ET par la page. Sans
 * `cache`, les mêmes lignes partaient deux fois vers Supabase.
 */
export const getProduct = cache(async (
  brandSlug: string,
  productSlug: string
): Promise<{ product: Product; brand: Brand } | null> => {
  const brand = await getBrand(brandSlug);
  if (!brand) return null;

  const supabase = await createClient();
  if (!supabase) {
    const demo = DEMO_PRODUCTS.find(
      (p) => p.brand_id === brand.id && p.slug === productSlug
    );
    return demo ? { product: demo, brand } : null;
  }

  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("brand_id", brand.id)
    .eq("slug", productSlug)
    .eq("status", "published")
    .maybeSingle();

  report("fiche de la pièce", error);
  if (!data) return null;
  // Ne sert qu'à reclasser : même raison que pour `getProductsByBrand`.
  delete (data as { rangement_boutique?: unknown }).rangement_boutique;
  return { product: data as Product, brand };
});

/* ---------------- posts ---------------- */

export async function getPosts(limit?: number): Promise<Post[]> {
  const supabase = await createClient();
  if (!supabase) return DEMO_POSTS.slice(0, limit);

  let q = supabase
    .from("posts")
    .select(`*, ${BRAND_REF}`)
    .eq("status", "published")
    .order("published_at", { ascending: false });
  if (limit) q = q.limit(limit);

  const { data, error } = await q;
  report("liste des posts", error);
  if (error || !data) return DEMO_POSTS.slice(0, limit);
  return data as unknown as Post[];
}

/*
 * Mémorisée le temps d'une requête : le post et son titre sont lus par
 * `generateMetadata` (le titre de l'onglet) ET par la page. Sans
 * `cache`, la même ligne partait deux fois vers Supabase.
 */
export const getPost = cache(async (slug: string): Promise<Post | null> => {
  const supabase = await createClient();
  if (!supabase) return DEMO_POSTS.find((p) => p.slug === slug) ?? null;

  const { data, error } = await supabase
    .from("posts")
    .select(`*, ${BRAND_REF}`)
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();

  if (error) return DEMO_POSTS.find((p) => p.slug === slug) ?? null;
  return (data as unknown as Post) ?? null;
});

export async function getPostsByBrand(brandId: string): Promise<Post[]> {
  const supabase = await createClient();
  if (!supabase) return DEMO_POSTS.filter((p) => p.brand_id === brandId);

  const { data, error } = await supabase
    .from("posts")
    .select(`*, ${BRAND_REF}`)
    .eq("brand_id", brandId)
    .eq("status", "published")
    .order("published_at", { ascending: false });

  report("posts de la marque", error);
  if (error || !data) return [];
  return data as unknown as Post[];
}

/* ---------------- recherche ---------------- */

/* Les formes de la réponse sont dans `types.ts` : un composant client
   les importe, et il ne doit surtout pas importer ce fichier-ci. */
const RIEN: Recherche = { marques: [], pieces: [], posts: [], totalPieces: 0 };

/**
 * COMBIEN DE VIGNETTES DANS LA BANDE, ET POURQUOI HUIT.
 *
 * Elles étaient quatre, ce qui suffisait au panneau de l'annuaire où
 * elles s'enroulent sous les marques. Le pop-up de la barre leur donne
 * une colonne entière, en grille de quatre sur deux rangs : à quatre,
 * la moitié de la colonne restait vide, et le « + 306 » arrivait dès la
 * deuxième pièce. Huit remplissent la grille sans peser — ce sont huit
 * lignes de titre et d'adresse, pas huit fiches.
 */
const PIECES_MONTREES = 8;

/**
 * Trois posts, et c'est un plafond de lecture, pas de base.
 *
 * Le groupe « dans le site » vit sous les marques, dans la colonne de
 * gauche du pop-up. Au-delà de trois lignes il pousse la sortie vers
 * l'annuaire hors du panneau, pour des résultats qui sont presque
 * toujours les moins précis des trois groupes.
 */
const POSTS_MONTRES = 3;

/**
 * CE QUE L'ON LAISSE PASSER DANS UNE RECHERCHE, ET POURQUOI SI PEU.
 *
 * La saisie part dans un filtre PostgREST, où elle est écrite au milieu
 * d'une expression : `name=ilike.%…%`. Une virgule y sépare deux
 * conditions, une parenthèse ouvre un groupe, un point commence un
 * opérateur. Une recherche contenant l'un de ces caractères ne renvoie
 * donc pas « rien », elle renvoie une erreur de syntaxe — et, sur une
 * base moins bien tenue que celle-ci, elle est l'entrée d'une injection.
 *
 * `%` et `_` sont les jokers de `like` : les laisser passer permettrait
 * de demander la base entière en tapant un seul caractère.
 *
 * On ne garde donc que ce qui compose un nom de marque ou de pièce :
 * des lettres — accentuées comprises —, des chiffres, l'espace, le
 * trait d'union et l'apostrophe.
 */
function nettoyerLaRecherche(brut: string): string {
  return brut
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}\s'’-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
}

/**
 * Les marques et les pièces qui portent ce mot.
 *
 * SERVIE PAR LE CLIENT PUBLIC, ET C'EST CE QUI LA REND PARTAGEABLE. La
 * réponse ne dépend de personne — ce sont des fiches publiées — donc
 * elle peut être gardée par un cache commun à tous les visiteurs plutôt
 * que recalculée à chaque frappe. Voir les en-têtes de `/api/recherche`.
 *
 * DEUX LETTRES AU MINIMUM. À une seule, on ne cherche pas, on parcourt :
 * la réponse ferait plusieurs centaines de lignes et n'apprendrait rien.
 */
export async function rechercher(brut: string): Promise<Recherche> {
  const q = nettoyerLaRecherche(brut);
  if (q.length < 2) return RIEN;

  const motif = `%${q}%`;
  const bas = q.toLowerCase();

  const supabase = createPublicClient();

  /* Sans base, on cherche dans les données de démonstration : le site
     doit rester utilisable pendant que tu travailles le design. */
  if (!supabase) {
    const marques = DEMO_BRANDS.filter((b) => b.name.toLowerCase().includes(bas));
    const pieces = DEMO_PRODUCTS.filter((p) => p.name.toLowerCase().includes(bas));
    const posts = DEMO_POSTS.filter((p) => p.title.toLowerCase().includes(bas));
    return {
      marques: marques.slice(0, 6).map((b) => ({
        slug: b.slug,
        name: b.name,
        ville: [b.city, b.country].filter(Boolean).join(" · "),
        categorie: b.categories[0] ?? null,
        visuel: b.logo_url ?? b.cover_url,
      })),
      pieces: pieces.slice(0, PIECES_MONTREES).map((p) => ({
        id: p.id,
        adresse: `/marques/${p.brand?.slug ?? ""}/${p.slug ?? p.id}`,
        name: p.name,
        image: p.images?.[0] ?? p.image_url,
      })),
      posts: posts.slice(0, POSTS_MONTRES).map((p) => ({ slug: p.slug, title: p.title })),
      totalPieces: pieces.length,
    };
  }

  const [reponseMarques, reponsePieces, reponsePosts] = await Promise.all([
    supabase
      .from("brands")
      .select("slug,name,city,country,categories,logo_url,cover_url")
      .eq("status", "published")
      .ilike("name", motif)
      .limit(6),
    /* Par une fonction et non par la table : lue en visiteur, la table
       passe ses règles d'accès pièce par pièce, et la recherche prenait
       huit secondes. La fonction ne rend que ce qui est public, et ne
       compte qu'à partir de trois lettres. Voir migrations 53 et 54. */
    supabase.rpc("rechercher_pieces", { p_q: q, p_limite: PIECES_MONTREES }),
    /*
     * LES POSTS NE SONT DEMANDÉS QUE POUR LE POP-UP DE LA BARRE, et ils
     * ne coûtent presque rien : le journal compte quelques dizaines
     * d'entrées et l'on n'en ramène que le titre et l'adresse. Les
     * écrans qui ne s'en servent pas — l'annuaire, l'accueil — ignorent
     * simplement le champ.
     */
    supabase
      .from("posts")
      .select("slug,title")
      .eq("status", "published")
      .ilike("title", motif)
      .limit(POSTS_MONTRES),
  ]);

  report("recherche de marques", reponseMarques.error);
  report("recherche de pièces", reponsePieces.error);
  report("recherche de posts", reponsePosts.error);

  type LigneMarque = {
    slug: string;
    name: string;
    city: string | null;
    country: string | null;
    categories: string[] | null;
    logo_url: string | null;
    cover_url: string | null;
  };

  type LignePiece = {
    id: string;
    slug: string | null;
    name: string;
    image_url: string | null;
    image: string | null;
    marque: string | null;
  };
  const brutPieces = (reponsePieces.data ?? null) as { total: number | null; pieces: LignePiece[] } | null;

  const marques = ((reponseMarques.data ?? []) as LigneMarque[]).map((b) => ({
    slug: b.slug,
    name: b.name,
    ville: [b.city, b.country].filter(Boolean).join(" · "),
    categorie: b.categories?.[0] ?? null,
    visuel: b.logo_url ?? b.cover_url,
  }));

  const pieces = (brutPieces?.pieces ?? [])
    /* Une pièce dont on ne connaît plus la marque n'a pas d'adresse :
       l'afficher mènerait à une page qui n'existe pas. */
    .filter((p) => p.marque)
    .map((p) => ({
      id: p.id,
      adresse: `/marques/${p.marque}/${p.slug ?? p.id}`,
      name: p.name,
      image: p.image ?? p.image_url,
    }));

  const posts = ((reponsePosts.data ?? []) as { slug: string; title: string }[]).map((p) => ({
    slug: p.slug,
    title: p.title,
  }));

  return {
    marques,
    pieces,
    posts,
    totalPieces: brutPieces?.total ?? pieces.length,
  };
}

/* ---------- les drops ---------- */

/** Les pièces qu'une marque a mises en ligne un même jour (migration 56). */
export type Drop = {
  jour: string;
  brand_id: string;
  brand_slug: string;
  brand_name: string;
  logo_url: string | null;
  total: number;
  pieces: Product[];
};

/**
 * Les drops des deux dernières semaines, repérés par la relecture
 * nocturne des catalogues : une pièce vue pour la première fois est une
 * pièce qui vient de tomber. Le premier import d'une marque est écarté
 * par la base.
 */
const lireLesDrops = unstable_cache(
  async (): Promise<Drop[]> => {
    const supabase = createPublicClient();
    if (!supabase) return [];
    const { data, error } = await supabase.rpc("derniers_drops", { p_jours: 14, p_par_drop: 12 });
    // Une erreur lève, pour que le cache ne garde pas une liste vide une demi-heure.
    if (error) throw new Error(error.message);
    return (data ?? []) as Drop[];
  },
  ["derniers-drops"],
  // La relecture passe la nuit : une demi-heure de cache ne cache rien de neuf.
  { revalidate: 1800 }
);

export async function getDerniersDrops(): Promise<Drop[]> {
  try {
    return await lireLesDrops();
  } catch (e) {
    console.error("[drops]", e);
    return [];
  }
}

