"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { estActif } from "./LienNav";

type Lien = { href: string; label: string };

/*
 * LA BARRE EN ICÔNES, AVEC UNE LUEUR QUI GLISSE.
 *
 * Choisie sur la toile de maquettes (piste « F en icônes ») : chaque page
 * est une icône, le lien survolé s'ouvre sur son nom, et une seule lueur
 * aux couleurs du thème voyage d'un lien à l'autre. Hors de la barre,
 * elle revient sur la page où l'on est, dont le nom reste écrit.
 *
 * LA PLACE DE LA LUEUR EST CALCULÉE, PAS MESURÉE. Les liens changent de
 * largeur en même temps qu'elle se déplace : mesurer leur position à
 * l'instant du survol donnerait celle d'avant l'ouverture. On connaît en
 * revanche la largeur finale de chacun (une icône, plus son nom s'il est
 * ouvert), donc on additionne. Les seules mesures sont celles des noms,
 * prises une fois les polices chargées.
 */

// Les mêmes valeurs que `.li-lien` et `.li-ouvert .li-nom` dans globals.css.
const ICONE = 42;
const ECART = 2;
const ESPACE_NOM = 8;

const DESSINS: Record<string, string> = {
  "/": "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  "/marques": "M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9zM7.5 7.5h.01",
  "/pieces": "M12 7a2 2 0 1 1 2-2M12 7v2L3 16a1 1 0 0 0 .6 1.8h16.8A1 1 0 0 0 21 16l-9-7",
  "/swipe": "M9 4h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM7 7.5l-2.2.6a1.5 1.5 0 0 0-1 1.8l2.4 8.6",
  "/drops": "M13 2L4 14h7l-1 8 9-12h-7z",
  "/posts": "M5 3h11l3 3v15H5zM8 9h8M8 13h8M8 17h5",
  "/populaires":
    "M12 20s-7-4.4-8.6-8.8C2.3 8 4.2 5 7.3 5c1.9 0 3.2 1 4.7 2.8C13.5 6 14.8 5 16.7 5c3.1 0 5 3 3.9 6.2C19 15.6 12 20 12 20z",
  "/forum": "M4 5h16v11H9l-5 4z",
  "/admin": "M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z",
  "/a-propos": "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01",
};
const DESSIN_PAR_DEFAUT = "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z";

export default function LiensIcones({ liens }: { liens: Lien[] }) {
  const chemin = usePathname();
  const actif = liens.findIndex((l) => estActif(l.href, chemin));
  const noms = useRef<(HTMLSpanElement | null)[]>([]);
  const [largeurs, setLargeurs] = useState<number[] | null>(null);
  const [vise, setVise] = useState<number | null>(null);

  useLayoutEffect(() => {
    const mesurer = () => setLargeurs(noms.current.map((n) => n?.scrollWidth ?? 0));
    mesurer();
    document.fonts?.ready.then(mesurer);
  }, [liens]);

  const ouvert = (i: number) => i === actif || i === vise;
  const largeur = (i: number) => ICONE + (ouvert(i) ? (largeurs?.[i] ?? 0) + ESPACE_NOM : 0);

  const cible = vise ?? (actif >= 0 ? actif : null);
  let gauche = 0;
  for (let j = 0; cible !== null && j < cible; j++) gauche += largeur(j) + ECART;

  return (
    <div
      className={`liens-icones${largeurs ? " li-pret" : ""}`}
      onMouseLeave={() => setVise(null)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setVise(null);
      }}
    >
      <span
        aria-hidden
        className="li-lueur"
        style={{
          width: cible === null ? 0 : largeur(cible),
          transform: `translateX(${gauche}px)`,
          opacity: cible === null || !largeurs ? 0 : 1,
        }}
      />
      {liens.map((lien, i) => (
        <Link
          key={lien.href}
          href={lien.href}
          aria-label={lien.label}
          aria-current={i === actif ? "page" : undefined}
          onMouseEnter={() => setVise(i)}
          onFocus={() => setVise(i)}
          className={`li-lien${ouvert(i) ? " li-ouvert" : ""}`}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d={DESSINS[lien.href] ?? DESSIN_PAR_DEFAUT} />
          </svg>
          <span className="li-nom" aria-hidden>
            <span
              ref={(n) => {
                noms.current[i] = n;
              }}
            >
              {lien.label}
            </span>
          </span>
        </Link>
      ))}
    </div>
  );
}
