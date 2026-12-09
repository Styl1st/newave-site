import type { Metadata } from "next";
import Link from "next/link";
import ListeFavoris from "@/components/ListeFavoris";
import TirerUneMarque from "@/components/TirerUneMarque";
import { CoeurPlein } from "@/components/LigneMarque";
import Grille from "@/components/Grille";
import ProductCard, { CADRES_VITRINE, DECALAGES_VITRINE } from "@/components/ProductCard";
import { getFavoriteBrands } from "@/lib/favorites";
import { getLikeCounts, getMesPiecesAimees } from "@/lib/likes";
import { getBrands } from "@/lib/queries";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Mes favoris" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ vue?: string }> };

/*
 * DEUX LISTES À SOI, DERRIÈRE LE CŒUR DE LA BARRE : les marques qu'on
 * suit, et les pièces qu'on a aimées (au swipe comme sur une fiche). Un
 * paramètre d'adresse plutôt qu'un état : chaque onglet se partage et
 * revient tel quel avec le bouton retour.
 */
export default async function FavorisPage({ searchParams }: Props) {
  const profile = await requireUser();
  const vue = (await searchParams).vue === "pieces" ? "pieces" : "marques";

  const [brands, pieces] = await Promise.all([getFavoriteBrands(), getMesPiecesAimees()]);
  const coeurs =
    vue === "pieces" ? await getLikeCounts(pieces.map((p) => p.id)) : new Map<string, number>();

  /*
   * L'annuaire ne descend QUE pour la page vide.
   *
   * Le bouton « au hasard » a besoin de savoir dans quoi tirer, mais
   * c'est le seul état qui l'affiche : faire payer cette requête à une
   * liste pleine reviendrait à charger cent trente-six marques pour
   * n'en montrer aucune. On n'envoie que les adresses, pas les fiches.
   */
  const aTirer =
    vue === "marques" && brands.length === 0 ? (await getBrands()).map((b) => b.slug) : [];

  return (
    <div className="mx-auto w-full max-w-6xl px-[var(--pad)] py-7 sm:py-11">
      <header className="rise mb-7">
        <p className="eyebrow m-0">{profile.display_name ?? profile.email}</p>
        <h1 className="m-0 mt-2 text-[clamp(24px,5.6vw,38px)] font-extrabold leading-[1.05] tracking-[-0.03em] text-white">
          Mes favoris
        </h1>
        <p className="m-0 mt-4 max-w-2xl text-[15px] leading-relaxed text-white/84">
          Ta liste à toi. Elle ne se voit nulle part ailleurs.
        </p>
      </header>

      <nav
        aria-label="Mes favoris"
        className="cp-onglets rise rise-1 mb-6"
        style={{ "--rang": vue === "marques" ? 0 : 1, width: "min(100%, 380px)" } as React.CSSProperties}
      >
        <span aria-hidden className="cp-onglets-pastille" />
        <Link
          href="/favoris"
          aria-current={vue === "marques" ? "page" : undefined}
          className={`cp-onglet${vue === "marques" ? " cp-onglet-choisi" : ""}`}
        >
          Marques suivies
          <span className="tabular-nums opacity-60">{brands.length}</span>
        </Link>
        <Link
          href="/favoris?vue=pieces"
          aria-current={vue === "pieces" ? "page" : undefined}
          className={`cp-onglet${vue === "pieces" ? " cp-onglet-choisi" : ""}`}
        >
          Pièces aimées
          <span className="tabular-nums opacity-60">{pieces.length}</span>
        </Link>
      </nav>

      {vue === "pieces" ? (
        pieces.length === 0 ? (
          <div className="rise rise-2 flex flex-col items-center gap-4 py-12 text-center">
            <CoeurPlein className="h-[30px] w-[30px] text-white/70" />
            <p className="m-0 max-w-md text-[15px] leading-relaxed text-white/85">
              Aucune pièce aimée pour l&apos;instant. Le cœur sur une pièce, ou « Je garde »
              au swipe, la range ici.
            </p>
            <div className="flex flex-wrap justify-center gap-4 text-[13.5px] font-bold">
              <Link href="/swipe" className="bf-lien">
                Essayer le swipe
              </Link>
              <Link href="/pieces" className="bf-lien">
                Parcourir les pièces
              </Link>
            </div>
          </div>
        ) : (
          // La grille de la page Pièces, cadres alternés et décalages compris.
          <div className="rise rise-2">
            <Grille variante="pieces" memoire="favoris-pieces" selecteur={false}>
              {pieces.map((p, i) => (
                <div key={p.id} data-reveal className={DECALAGES_VITRINE[i % 5]}>
                  <ProductCard
                    product={p}
                    brandSlug={p.brand?.slug}
                    likes={{ count: coeurs.get(p.id) ?? 0, liked: true }}
                    nue
                    ratio={CADRES_VITRINE[i % 3]}
                    prioritaire={i < 8}
                    showBrand
                  />
                </div>
              ))}
            </Grille>
          </div>
        )
      ) : brands.length === 0 ? (
        /*
         * UNE PAGE VIDE QUI PROPOSE TROIS SORTIES, ET C'EST LE POINT.
         *
         * Elle n'en offrait qu'une, noyée dans une phrase, et se lisait
         * donc comme une impasse : on arrivait sur ses favoris, il n'y
         * avait rien, et il n'y avait rien à faire non plus. On garde la
         * page — y renvoyer automatiquement vers l'annuaire priverait de
         * tout repère quelqu'un qui a cliqué exprès sur « Marques suivies » —
         * mais on en fait une invitation.
         *
         * Trois sorties parce qu'on ne sait pas laquelle correspond :
         * chercher soi-même, se laisser porter, ou aller voir ce que les
         * autres ont retenu. La troisième est en retrait : c'est un
         * détour, pas une réponse à « ma liste est vide ».
         */
        <div className="glass rise rise-1 flex flex-col items-center gap-5 p-8 text-center sm:p-12">
          <span className="grid h-16 w-16 place-items-center rounded-[20px] bg-white/12">
            <CoeurPlein className="h-[30px] w-[30px] text-white/85" />
          </span>

          <p className="m-0 max-w-md text-[15px] leading-relaxed text-white/88">
            Tu ne suis encore aucune marque. Le cœur, sur une carte de marque, la range
            ici. C&apos;est ta liste à toi, elle ne se voit nulle part ailleurs.
          </p>

          {/* Empilés sur téléphone, côte à côte dès qu'il y a la place :
              deux boutons de quarante caractères sur une seule ligne de
              trois cent quatre-vingt-dix pixels deviennent illisibles.

              Le tirage passe par le bouton de l'accueil plutôt que par
              un second dessin du même geste : c'est le même mot, la
              même destination, et il évite déjà de retomber deux fois
              sur la marque qu'on vient de quitter. */}
          <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center sm:justify-center">
            <Link href="/marques" className="card-light px-7 py-3.5 text-center">
              <span className="relative z-3 text-[14px] font-extrabold">
                Parcourir l&apos;annuaire
              </span>
            </Link>
            <div className="sm:w-[210px]">
              <TirerUneMarque slugs={aTirer} />
            </div>
          </div>

          <Link
            href="/populaires"
            className="text-[12.5px] font-semibold text-white/60 underline underline-offset-4 transition hover:text-white/90"
          >
            Ou voir ce que les autres mettent de côté
          </Link>
        </div>
      ) : (
        <div className="rise rise-1">
          <ListeFavoris brands={brands} />
        </div>
      )}
    </div>
  );
}
