"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { IconLoupe } from "./Icons";
import { declarerChampLocal } from "./recherche/champLocal";
import { vignette } from "@/lib/vignette";
import type { Recherche } from "@/lib/types";
import Raccourci from "@/components/Raccourci";

/**
 * Le champ de recherche du manifeste.
 *
 * IL NE CHERCHE PAS SUR L'ACCUEIL, IL EMMÈNE AILLEURS. C'est la seule
 * chose à comprendre de ce fichier. L'accueil n'a ni filtres, ni index
 * A→Z, ni mode liste : y fabriquer une deuxième recherche reviendrait à
 * proposer la moins bonne des deux, et à laisser croire que l'annuaire
 * n'a rien de plus. Ce champ propose donc des DESTINATIONS — une fiche
 * de marque, une fiche de pièce — et rend la main à `/marques` dès que
 * la question dépasse ce qu'une liste de six lignes peut dire.
 *
 * Les suggestions viennent de `/api/recherche`, la même route que celle
 * de l'annuaire. Aucune recherche n'est écrite ici : si un jour elle
 * change de comportement, les deux champs changent ensemble.
 *
 * LA SAISIE PART AVEC. `/marques` lit maintenant `?q=`, donc passer la
 * main à l'annuaire ne fait plus perdre ce qu'on avait tapé : la liste
 * arrive déjà réduite et son champ montre le même texte. C'est ce que
 * ce fichier attendait pour tenir sa promesse — envoyer ailleurs sans
 * faire recommencer.
 */

/** En deçà, on ne cherche pas, on parcourt. Même seuil que l'annuaire. */
const MINIMUM = 2;

/** Le temps qu'on laisse aux doigts avant d'aller interroger la base. */
const REPOS = 180;

export default function RechercheAccueil() {
  const router = useRouter();
  const champ = useRef<HTMLInputElement>(null);
  const bloc = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Recherche | null>(null);
  const [panneau, setPanneau] = useState(false);
  const [surligne, setSurligne] = useState(0);

  /*
   * ⌘K depuis n'importe où dans la page.
   *
   * Le manifeste occupe le premier écran : passé le pli, le champ n'est
   * plus là. Le raccourci le ramène sans avoir à remonter, et c'est le
   * même geste que sur l'annuaire — un réflexe ne s'apprend qu'une fois.
   *
   * Ctrl aussi bien que ⌘ : rien n'oblige à supposer un Mac.
   */
  /* La page porte son propre champ : le pop-up de la barre laisse donc
     ⌘K à celui-ci. Voir `champLocal`. */
  useEffect(() => declarerChampLocal(), []);

  useEffect(() => {
    const auClavier = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        champ.current?.focus();
        champ.current?.select();
        setPanneau(true);
      }
    };
    window.addEventListener("keydown", auClavier);
    return () => window.removeEventListener("keydown", auClavier);
  }, []);

  /*
   * On ferme en cliquant à côté, et surtout pas au `blur` du champ : le
   * `blur` part avant le clic, la suggestion visée n'existerait plus au
   * moment où le clic arrive. Voir `BrandDirectory`, qui a payé ce bug.
   */
  useEffect(() => {
    if (!panneau) return;
    const dehors = (e: MouseEvent) => {
      if (!bloc.current?.contains(e.target as Node)) setPanneau(false);
    };
    document.addEventListener("mousedown", dehors);
    return () => document.removeEventListener("mousedown", dehors);
  }, [panneau]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < MINIMUM) {
      setSuggestions(null);
      return;
    }

    const halte = new AbortController();
    const minuteur = setTimeout(() => {
      fetch(`/api/recherche?q=${encodeURIComponent(q)}`, { signal: halte.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((json: Recherche) => {
          setSuggestions(json);
          setSurligne(0);
        })
        .catch(() => {
          /* Frappe suivante, ou réseau : le panneau garde ce qu'il a. */
        });
    }, REPOS);

    return () => {
      clearTimeout(minuteur);
      halte.abort();
    };
  }, [query]);

  const proposees = suggestions?.marques ?? [];
  const pieces = suggestions?.pieces ?? [];

  /**
   * La sortie de secours : l'annuaire, qui sait tout faire de plus — et
   * il emporte la saisie.
   *
   * Sous le seuil, on ne l'emporte pas : une lettre ne réduit rien, et
   * un `?q=a` dans l'adresse ferait croire à un filtre là où il n'y a
   * qu'une frappe en cours.
   */
  function versLAnnuaire() {
    setPanneau(false);
    const q = query.trim();
    router.push(q.length >= MINIMUM ? `/marques?q=${encodeURIComponent(q)}` : "/marques");
  }

  function toucheDansLeChamp(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setPanneau(false);
      champ.current?.blur();
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      // Entrée ouvre la marque surlignée ; sans marque sous la main, on
      // renvoie vers l'annuaire plutôt que de ne rien faire du tout —
      // une touche Entrée qui ne produit rien passe pour une panne.
      const cible = panneau ? proposees[surligne] : undefined;
      if (cible) router.push(`/marques/${cible.slug}`);
      else versLAnnuaire();
      return;
    }

    if (!panneau || proposees.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSurligne((i) => (i + 1) % proposees.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSurligne((i) => (i - 1 + proposees.length) % proposees.length);
    }
  }

  const ouvrable =
    panneau && query.trim().length >= MINIMUM && (proposees.length > 0 || pieces.length > 0);

  return (
    <div ref={bloc} className="relative w-full text-left">
      <input
        ref={champ}
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setPanneau(true);
        }}
        onFocus={() => setPanneau(true)}
        onKeyDown={toucheDansLeChamp}
        placeholder="Chercher une marque, une pièce…"
        aria-label="Chercher une marque, une pièce"
        /* Le clavier du téléphone : une touche « Rechercher », et ni
           majuscule forcée ni correction sur un nom de marque. */
        enterKeyHint="search"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoComplete="off"
        /* `champ` seule : la classe pose sa taille, son verre et son
           halo de mise au point hors de toute couche Tailwind, donc une
           utilitaire de padding ou d'ombre posée ici ne servirait à
           rien. Le gabarit demandait un champ un peu plus grand pour le
           manifeste ; ce serait à `globals.css` de le dire, pas à ce
           fichier de le contourner. */
        /* `champ-loupe` seulement au doigt : c'est là que la loupe
           remplace le raccourci. Voir globals.css. */
        className="champ champ-trait champ-loupe relative z-40 sm:[padding-left:16px]"
      />

      {/* LA LOUPE PREND LA PLACE DU RACCOURCI, ET SEULEMENT AU DOIGT.

          Le champ du manifeste est le premier de la page et n'a rien
          au-dessus pour dire ce qu'il fait : sans le « ⌘ K », qui ne se
          tape pas sur un téléphone, il ne restait qu'un rectangle vide et
          son texte d'invite. La loupe le désigne d'un coup d'œil, avant
          même qu'on lise. En grand, c'est le raccourci qui tient ce rôle,
          et deux signes pour la même chose feraient un de trop. */}
      <IconLoupe className="pointer-events-none absolute left-3.5 top-1/2 z-40 h-4 w-4 -translate-y-1/2 text-white/45 sm:hidden" />

      {/* Le raccourci s'efface dès qu'on tape : il rappelle un geste, il
          n'a plus rien à dire une fois le curseur dedans. Et il ne
          s'affiche pas au doigt : un téléphone n'a ni ⌘ ni Ctrl, et le
          badge mangerait la place du texte d'invite. */}
      {!query && (
        <span className="pointer-events-none absolute right-4 top-1/2 z-40 hidden -translate-y-1/2 text-[10.5px] font-extrabold tracking-[0.06em] text-white/40 sm:block">
          <Raccourci />
        </span>
      )}

      {/*
       * LE PANNEAU FLOTTE AU LIEU DE POUSSER.
       *
       * Le manifeste est centré verticalement sur tout le premier écran.
       * Un panneau posé dans le flux aurait recentré le bloc entier à
       * chaque lettre tapée : le logo, la baseline et les boutons
       * remonteraient sous les doigts. Il est donc en surimpression,
       * ancré au champ, et il descend avec lui.
       */}
      {ouvrable && (
        <div className="rch-flottant absolute left-1/2 -top-12 z-30 w-[min(100vw,1000px)] -translate-x-1/2 overflow-y-auto pb-28 pt-[108px]" style={{ maxHeight: "80vh" }}>
          {/* Le fondu est large et sans bord ; le contenu garde la largeur du champ. */}
          <div className="mx-auto w-full max-w-[640px] px-4 sm:px-0">
          {proposees.length > 0 && (
            <>
              <p className="eyebrow m-0 mb-2">
                Marques · {proposees.length} résultat{proposees.length > 1 ? "s" : ""}
              </p>
              <div className="flex flex-col gap-0.5">
                {proposees.map((m, i) => (
                  <Link
                    key={m.slug}
                    href={`/marques/${m.slug}`}
                    onMouseEnter={() => setSurligne(i)}
                    className={`group flex items-center gap-3 rounded-[14px] px-2.5 py-2 transition ${
                      i === surligne ? "bg-white/10" : "hover:bg-white/6"
                    }`}
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-white/8 shadow-[inset_0_0_0_1px_rgba(255,255,255,.16)]">
                      {m.visuel ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={vignette(m.visuel, 160, { logo: true })}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-contain p-1"
                        />
                      ) : (
                        <span className="text-[11px] font-black text-white/60">
                          {m.name.trim().charAt(0).toUpperCase()}
                        </span>
                      )}
                    </span>

                    <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-white">
                      <Surligne texte={m.name} motif={query.trim()} />
                    </span>

                    {/* Sur la ligne choisie, le geste remplace la catégorie. */}
                    <span className="hidden shrink-0 text-[12px] font-semibold text-white/45 sm:block">
                      {i === surligne ? "Entrée ↵" : [m.categorie, m.ville].filter(Boolean).join(" · ")}
                    </span>
                  </Link>
                ))}
              </div>
            </>
          )}

          {pieces.length > 0 && (
            <>
              <p
                className={`eyebrow m-0 mb-2 ${proposees.length > 0 ? "mt-4" : ""}`}
              >
                Pièces · {suggestions?.totalPieces ?? pieces.length} résultat
                {(suggestions?.totalPieces ?? pieces.length) > 1 ? "s" : ""}
              </p>
              <div className="flex flex-wrap gap-2">
                {pieces.map((p) => (
                  <Link
                    key={p.id}
                    href={p.adresse}
                    title={p.name}
                    className="h-[60px] w-[60px] shrink-0 overflow-hidden rounded-[14px] bg-white/8 transition hover:scale-105"
                  >
                    {p.image && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={vignette(p.image, 160)}
                        alt={p.name}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </Link>
                ))}
              </div>
            </>
          )}

          {/* La ligne qui rend le champ honnête : ce qu'il ne sait pas
              faire, l'annuaire le fait, et on le dit plutôt que de
              laisser chercher. */}
          <button
            type="button"
            onClick={versLAnnuaire}
            className="mt-3 flex w-full items-center justify-between gap-3 rounded-[14px] px-2.5 py-2.5 text-left transition hover:bg-white/6"
          >
            <span className="text-[13px] font-bold text-white/70">
              Chercher dans l&apos;annuaire complet
            </span>
            <span className="shrink-0 text-[15px] font-black text-white/60">→</span>
          </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Le préfixe tapé, mis en évidence dans le nom.
 *
 * ON N'ÉCRIT PAS DE HTML À LA MAIN ICI : le texte surligné vient de ce
 * que quelqu'un a tapé, et le fabriquer en chaîne de balises serait
 * exactement l'endroit où l'on ouvre une faille. On découpe, React
 * échappe chaque morceau.
 */
function Surligne({ texte, motif }: { texte: string; motif: string }) {
  if (!motif) return <>{texte}</>;

  const i = texte.toLowerCase().indexOf(motif.toLowerCase());
  if (i < 0) return <>{texte}</>;

  return (
    <>
      {texte.slice(0, i)}
      <mark className="bg-transparent text-white underline decoration-[rgb(var(--accent-1))] decoration-2 underline-offset-[5px]">
        {texte.slice(i, i + motif.length)}
      </mark>
      {texte.slice(i + motif.length)}
    </>
  );
}
