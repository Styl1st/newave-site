import Link from "next/link";
import ColonneAccueil from "@/components/ColonneAccueil";
import Decouverte from "@/components/Decouverte";
import MarqueDeLaSemaine from "@/components/MarqueDeLaSemaine";
import PiecesAuHasard from "@/components/PiecesAuHasard";
import PostCard from "@/components/PostCard";
import RechercheAccueil from "@/components/RechercheAccueil";
import { enChiffres } from "@/components/chiffres";
import { IconChevron } from "@/components/Icons";
import { getBrands, getPosts, getVitrine } from "@/lib/queries";
import { pourLAnnuaire } from "@/lib/fiche-annuaire";
import { getMyFavorites } from "@/lib/favorites";
import { aUneIllustration } from "@/lib/medias";
import { repartirParMarque } from "@/lib/melange";
import Raccourci from "@/components/Raccourci";

/**
 * L'accueil : dire ce qu'est le site en trois secondes, puis ouvrir
 * trois portes — chercher, suivre la marque mise en avant, découvrir au
 * hasard.
 *
 * DEUX TEMPS, ET ILS N'ONT PAS LA MÊME FONCTION. Le manifeste occupe le
 * premier écran à lui seul : logo, phrase, champ de recherche, deux
 * boutons. Le corps qui suit est une page de magazine à deux colonnes,
 * où l'on entre volontairement, d'un coup de pouce.
 *
 * AUCUN COMPTEUR N'EST ÉCRIT EN DUR. Le gabarit en portait quatre
 * (136 marques, 1 284 pièces, 78 posts, 3 412 cœurs) : ce sont des
 * ordres de grandeur de maquette. Ceux qu'on peut compter honnêtement
 * ici — les marques, les posts — sont comptés ; le catalogue de pièces
 * ne descend pas jusqu'à cette page, donc son total n'est écrit nulle
 * part plutôt qu'approché.
 */

/** Le pas de rotation de la mise en avant, en millisecondes. */
const SEMAINE = 7 * 24 * 60 * 60 * 1000;

export default async function HomePage() {
  /*
   * `getPosts()` sans limite, et c'est délibéré.
   *
   * Le lien du bas dit « les N posts » : ce chiffre doit être le vrai,
   * or il n'existe pas d'autre façon de l'obtenir depuis cette page.
   * C'est exactement la requête que sert déjà `/posts`, sur un volume
   * qui se compte en dizaines. Le jour où il se comptera en milliers,
   * c'est un `count` qu'il faudra, pas trois posts de plus.
   *
   * `getVitrine(2)` plutôt que `getVitrine()` : deux pièces par marque
   * suffisent très largement pour en tirer trois au sort, et l'accueil
   * n'a aucune raison de descendre le millier de lignes que réclame la
   * page des pièces.
   */
  const [brands, posts, vitrine] = await Promise.all([
    getBrands(),
    getPosts(),
    getVitrine(2),
  ]);

  /*
   * LA MARQUE DE LA SEMAINE TOURNE TOUTE SEULE, ET ELLE TOURNE LE MÊME
   * JOUR POUR TOUT LE MONDE.
   *
   * Le rang se déduit du nombre de semaines écoulées depuis le premier
   * janvier 1970 — qui tombait un jeudi, d'où les quatre jours retirés
   * pour que le changement ait lieu le lundi. Deux conséquences qui
   * valent la ligne de calcul : la sélection ne bouge pas d'un rendu à
   * l'autre pendant sept jours, et personne n'a rien à administrer.
   *
   * À défaut de marques mises en avant, l'annuaire fait tourner les
   * siennes : une page d'accueil sans marque en tête n'aurait plus de
   * sujet.
   */
  const alaUne = brands.filter((b) => b.featured);
  const roue = alaUne.length > 0 ? alaUne : brands;
  const indice =
    roue.length > 0 ? Math.floor((Date.now() - 4 * 86400000) / SEMAINE) % roue.length : 0;
  const vedette = roue[indice];
  const suite = Array.from(
    { length: Math.min(3, Math.max(roue.length - 1, 0)) },
    (_, i) => roue[(indice + 1 + i) % roue.length]
  );

  /* Le cœur de la marque en avant, en une requête pour une seule
     marque : les autres cartes de la page n'en portent pas. */
  const favoris = await getMyFavorites(vedette ? [vedette.id] : []);

  /*
   * La réserve du tirage au sort, constituée ICI et non dans le
   * navigateur : le tirage doit être le même des deux côtés, sans quoi
   * les trois pièces changent sous les yeux au premier rendu. Voir
   * `PiecesAuHasard`.
   *
   * `repartirParMarque` alterne les marques : sans lui, celle qui a le
   * plus gros catalogue trusterait les trois cases.
   */
  const reserve = repartirParMarque(vitrine.filter(aUneIllustration)).slice(0, 18);
  const derniers = posts.slice(0, 3);

  return (
    <div className="mx-auto w-full max-w-6xl px-[var(--pad)]">
      {/* ---------- A · le manifeste ----------
          Il occupe le premier écran à lui seul. Ce qui vient ensuite se
          mérite d'un coup de pouce : c'est la différence entre une page
          d'accueil et une liste. */}
      <section className="premier-ecran relative flex flex-col items-center justify-center pb-1 pt-5 text-center sm:py-14">
        {/*
         * LE LOGO, PLUS PETIT AU TÉLÉPHONE.
         *
         * À 212 px de large, il prenait le tiers du premier écran et
         * repoussait les marques sous la ligne de flottaison : on voyait
         * l'univers, jamais ce qu'il y a à explorer. Il avait donc
         * disparu du téléphone. Il revient à 120 px, ce qui suffit à
         * l'identité tout en laissant le ruban « Découvre de nouvelles
         * marques » dans le premier écran, juste sous les deux boutons.
         * En grand, rien ne change.
         *
         * Décoratif pour les lecteurs d'écran : le nom du site est déjà
         * dans le titre principal, juste dessous.
         */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/logo-white.webp"
          alt=""
          aria-hidden="true"
          /* L'intro de l'accueil fait glisser son logo jusqu'ici : elle
             retrouve celui-ci par cet attribut. Voir `IntroPortail`.
             L'ombre prend la teinte du thème, comme celle des blobs :
             un violet écrit en dur sur un fond vert se voyait. */
          data-logo-accueil
          className="rise w-[min(34%,120px)] drop-shadow-[0_6px_20px_rgba(var(--voile),0.5)] sm:w-[min(70%,320px)]"
        />

        {/* Le titre de la page, pour les lecteurs d'écran comme pour les
            moteurs : c'est la promesse du site, et l'accueil était la
            seule page sans titre principal. */}
        <h1 className="tagline rise rise-1 mt-4 text-[clamp(11px,2.9vw,13px)] leading-[1.9] sm:mt-6">
          <span className="sr-only">NEWAVE SPHERE, </span>
          {/* Les espaces avant les retours à la ligne ne se voient pas,
              mais sans eux le titre se lit « marques&d'artistes ». */}
          Média de marques <br />& <br />
          d&apos;artistes indépendants
        </h1>

        <p className="rise rise-2 mt-4 max-w-[620px] text-[clamp(15px,4vw,18px)] leading-[1.6] text-white/92 sm:mt-7">
          Celles et ceux qui créent en dehors des circuits classiques : marques
          naissantes, pièces uniques, séries courtes.
        </p>

        {/* Le champ mène à une fiche ou à l'annuaire, jamais à une
            deuxième recherche maison. Voir `RechercheAccueil`. */}
        <div className="rise rise-3 relative z-30 mt-6 w-full max-w-[640px] sm:mt-8">
          <RechercheAccueil />
        </div>

        {/* Ce qu'il y a à voir, et le geste pour le chercher. Aucun de
            ces deux nombres n'est écrit en dur : voir l'en-tête. */}
        <p className="rise rise-3 mt-3.5 text-[11.5px] font-semibold tracking-[0.02em] text-white/85">
          {brands.length > 0 && <>{enChiffres(brands.length)} marques</>}
          {brands.length > 0 && posts.length > 0 && " · "}
          {posts.length > 0 && <>{enChiffres(posts.length)} posts</>}
          <span className="hidden sm:inline"> · <Raccourci colle /> pour chercher d&apos;où que tu sois</span>
        </p>

        {/*
         * LES QUATRE PUCES DE RACCOURCI DU GABARIT ONT ÉTÉ RETIRÉES.
         *
         * « Streetwear 87 · Denim 70 · Maille 52 · Bijoux 39 » : quatre
         * rayons pris au hasard du classement, entre le champ de
         * recherche qui mène partout et les deux boutons qui sont le
         * geste de la page. Elles n'ajoutaient rien à l'un ni aux
         * autres, et le rayon qu'on cherche vraiment est le cinquième
         * une fois sur deux.
         *
         * `/marques?cat=` reste en place et reste utile : c'est là que
         * mènent les catégories du panneau de l'annuaire, où elles sont
         * toutes visibles au lieu de quatre.
         */}

        {/* EMPILÉS ET PLEINE LARGEUR AU DOIGT.

            Côte à côte, les deux boutons se partagent quatre cents pixels
            moins la gouttière : chacun tombe sous les cent soixante, le
            libellé du premier — « Explorer les 136 marques » — passe sur
            deux lignes, et les deux hauteurs ne s'accordent plus. Empilés,
            ils gardent leur phrase entière et se visent sans regarder. */}
        <div className="rise rise-4 mt-6 flex w-full max-w-[420px] flex-col items-stretch gap-[9px] sm:mt-8 sm:w-auto sm:max-w-none sm:flex-row sm:items-center sm:justify-center sm:gap-3">
          <Link href="/marques" className="card-light px-6 py-3.5 text-center">
            <span className="relative z-3 text-[14px] font-extrabold tracking-[-0.01em]">
              {brands.length > 0
                ? `Explorer les ${enChiffres(brands.length)} marques`
                : "Explorer l'annuaire"}
            </span>
          </Link>
          <Link
            href="/posts"
            className="rounded-[var(--radius)] border border-white/40 bg-white/8 px-6 py-3.5 text-center text-[14px] font-extrabold text-white transition hover:border-white/70 hover:bg-white/20 active:scale-[.97]"
          >
            Voir les posts
          </Link>
        </div>

        {/* En grand seulement : au téléphone, la suite est déjà à
            l'écran, juste dessous. */}
        <a
          href="#la-suite"
          aria-label="Descendre vers la marque de la semaine"
          className="mt-14 hidden flex-col items-center gap-1 text-white/85 transition hover:text-white sm:inline-flex"
        >
          <span className="text-[10px] font-black uppercase tracking-[0.18em]">La suite</span>
          <IconChevron className="invite h-5 w-5" />
        </a>
      </section>

      {/* ---------- la transition ----------
          Le ruban de découverte tenait le milieu de l'ancienne page. Il
          garde sa place ici, entre le manifeste et le corps : c'est la
          première preuve par l'image qu'il y a des marques derrière la
          phrase, et c'est la troisième porte annoncée plus haut —
          découvrir sans rien chercher. Sur téléphone, une bande qui se
          fait glisser du doigt vaut mieux qu'une grille de plus. */}
      <div id="la-suite" className="scroll-mt-24">
        {/* Le ruban ne lit que le nom, l'adresse et le logo : on ne lui
            envoie que ça. Voir `FicheDuRuban`. */}
        <Decouverte
          brands={brands.map(({ id, slug, name, logo_url }) => ({ id, slug, name, logo_url }))}
        />
      </div>

      {/* ---------- B · le corps, à deux colonnes ----------
          Sous 1024 pixels la colonne de droite passe SOUS le contenu
          principal : c'est une colonne d'appoint, elle ne doit jamais
          rétrécir la lecture pour tenir à côté. */}
      <div className="grid grid-cols-1 items-start gap-7 pb-6 lg:grid-cols-[minmax(0,1fr)_330px]">
        <div className="flex min-w-0 flex-col gap-11 sm:gap-14">
          {vedette && (
            <section>
              <div className="mb-5 flex items-end justify-between gap-4">
                <div className="min-w-0">
                  <p className="eyebrow m-0">L&apos;annuaire</p>
                  <h2 className="m-0 mt-2 text-[clamp(19px,4.4vw,26px)] font-extrabold leading-[1.15] tracking-[-0.03em] text-white">
                    La marque de la semaine
                  </h2>
                </div>
                <Link
                  href="/marques"
                  className="shrink-0 text-[13px] font-bold text-white/80 underline decoration-white/40 underline-offset-4 transition hover:text-white hover:decoration-white"
                >
                  Toutes les marques
                </Link>
              </div>

              <MarqueDeLaSemaine
                brand={pourLAnnuaire(vedette)}
                favori={{ initial: favoris.has(vedette.id) }}
              />
            </section>
          )}

          <PiecesAuHasard pieces={reserve} />

          {derniers.length > 0 && (
            <section>
              <div className="mb-5 flex items-end justify-between gap-4">
                <div className="min-w-0">
                  <p className="eyebrow m-0">Les publications</p>
                  <h2 className="m-0 mt-2 text-[clamp(19px,4.4vw,26px)] font-extrabold leading-[1.15] tracking-[-0.03em] text-white">
                    Nos derniers posts
                  </h2>
                </div>
                <Link
                  href="/posts"
                  className="shrink-0 text-[13px] font-bold text-white/80 underline decoration-white/40 underline-offset-4 transition hover:text-white hover:decoration-white"
                >
                  Les {enChiffres(posts.length)} posts
                </Link>
              </div>

              {/* Une seule colonne au téléphone : c'est la règle du
                  cahier des charges pour les posts, et c'est la même
                  que celle de la mosaïque de `/posts`.

                  À MÊME LE FOND, COMME LES PIÈCES juste au-dessus : la
                  photo en rayon 4, le texte dessous, sans carte claire ni
                  pastille. Plus d'écart vertical que d'horizontal, parce
                  que c'est le texte, et non un bord de carte, qui sépare
                  maintenant deux posts au téléphone. */}
              <div className="grid grid-cols-1 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-y-7">
                {derniers.map((p) => (
                  <PostCard key={p.id} post={p} nue />
                ))}
              </div>
            </section>
          )}

          {/* ---------- le bandeau de sortie ----------
              La dernière chose de la colonne, et la seule qui ne montre
              rien : arrivé là, on n'a plus besoin d'être séduit, on a
              besoin d'une porte. */}
          <Link href="/marques" className="card-light block px-6 py-6 sm:px-8">
            <span className="relative z-3 flex items-center justify-between gap-5">
              <span className="min-w-0">
                <span className="block text-[clamp(16px,3.6vw,20px)] font-extrabold leading-tight tracking-[-0.02em] text-[var(--color-ink)]">
                  {brands.length > 0
                    ? `Explorer les ${enChiffres(brands.length)} marques de l'annuaire`
                    : "Explorer l'annuaire"}
                </span>
                <span className="mt-1.5 block text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#6a5a92]">
                  Recherche, index A→Z, mode liste
                </span>
              </span>
              <span aria-hidden className="shrink-0 text-[20px] font-black text-[#3a2470]">
                →
              </span>
            </span>
          </Link>
        </div>

        {/* La colonne reçoit les posts SUIVANTS, pas les mêmes que la
            colonne principale : un rail qui répète ce qu'on vient de
            lire n'ajoute rien et allonge la page pour rien. */}
        <ColonneAccueil
          marques={suite}
          tirage={brands.map(({ slug, name }) => ({ slug, name }))}
          posts={posts.slice(3, 6)}
        />
      </div>
    </div>
  );
}
