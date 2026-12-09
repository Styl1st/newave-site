"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { IconChevron, IconCoeur, IconGrid, IconImage, IconTag, IconUser } from "./Icons";
import { LogoutButton } from "./AccountForms";
import PhotoCompte from "@/components/compte/PhotoCompte";

const ICONES = {
  favoris: IconCoeur,
  marque: IconTag,
  admin: IconGrid,
} as const;

export type Espace = {
  href: string;
  label: string;
  note: string;
  compte: number | null;
  icone: keyof typeof ICONES;
};

export type Identite = {
  id: string;
  nom: string;
  email: string | null;
  initiale: string;
  photo: string | null;
  role: string | null;
};

type Onglet = "profil" | "apparence";

const REGLAGES = [
  { id: "profil" as const, label: "Profil", Icone: IconUser },
  { id: "apparence" as const, label: "Apparence", Icone: IconImage },
];

/*
 * LA PAGE DE COMPTE, EN UNE SEULE COLONNE.
 *
 * Elle avait deux visages : un rail de réglages à gauche au grand écran,
 * un « hub » de cartes qui ouvrait des sous-pages au téléphone. Deux
 * chemins pour les mêmes destinations, une ligne « Notifications » qui
 * n'ouvrait rien, et des raccourcis (marques suivies, espace marque)
 * rangés sous les réglages, où on ne les cherchait pas.
 *
 * Elle se lit maintenant de haut en bas, pareil partout : qui l'on est,
 * où l'on va (les espaces, en cartes), puis ce qu'on règle (deux
 * onglets, avec la même pastille qui glisse que la barre du haut).
 */
export default function CompteEcran({
  espaces,
  identite,
  profil,
  apparence,
}: {
  espaces: Espace[];
  identite: Identite;
  profil: React.ReactNode;
  apparence: React.ReactNode;
}) {
  const [onglet, setOnglet] = useState<Onglet>("profil");
  const boutons = useRef<(HTMLButtonElement | null)[]>([]);
  const rang = REGLAGES.findIndex((r) => r.id === onglet);

  // Les flèches passent d'un onglet à l'autre, comme le veut le motif `tablist`.
  function auClavier(e: React.KeyboardEvent<HTMLDivElement>) {
    let vise = rang;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") vise = (rang + 1) % REGLAGES.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp")
      vise = (rang - 1 + REGLAGES.length) % REGLAGES.length;
    else if (e.key === "Home") vise = 0;
    else if (e.key === "End") vise = REGLAGES.length - 1;
    else return;
    e.preventDefault();
    setOnglet(REGLAGES[vise].id);
    boutons.current[vise]?.focus();
  }

  return (
    <div className="flex flex-col gap-7 sm:gap-9">
      {/* ---------- qui l'on est ---------- */}
      <header className="rise flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1">
          {/* La photo se change en touchant le carré : voir `PhotoCompte`. */}
          <PhotoCompte
            id={identite.id}
            initiale={identite.initiale}
            avatar={identite.photo}
            taille={72}
            arrondi={22}
          >
            <p className="eyebrow m-0">Ton compte</p>
            <h1 className="m-0 mt-1 truncate text-[clamp(22px,4.6vw,32px)] font-extrabold leading-[1.05] tracking-[-0.03em] text-white">
              {identite.nom}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {identite.email && (
                <p className="m-0 min-w-0 truncate text-[14px] font-medium text-white/70">
                  {identite.email}
                </p>
              )}
              {identite.role && <span className="badge">{identite.role}</span>}
            </div>
          </PhotoCompte>
        </div>
        <LogoutButton classe="cp-deconnexion" />
      </header>

      {/* ---------- où l'on va ---------- */}
      {espaces.length > 0 && (
        <nav aria-label="Mes espaces" className="cp-espaces rise rise-1">
          {espaces.map((e) => {
            const Icone = ICONES[e.icone];
            return (
              <Link key={e.href} href={e.href} className="cp-espace">
                <span className="cp-espace-icone">
                  <Icone className="h-[19px] w-[19px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-extrabold text-white">
                    {e.label}
                  </span>
                  <span className="mt-0.5 block truncate text-[12.5px] font-semibold text-white/55">
                    {e.note}
                  </span>
                </span>
                {e.compte !== null && (
                  <span className="text-[22px] font-black tabular-nums leading-none text-white">
                    {e.compte}
                  </span>
                )}
                <IconChevron className="cp-espace-fleche h-4 w-4 shrink-0 -rotate-90" />
              </Link>
            );
          })}
        </nav>
      )}

      {/* ---------- ce qu'on règle ---------- */}
      <div className="rise rise-2 flex flex-col gap-5">
        <div
          role="tablist"
          aria-label="Réglages du compte"
          onKeyDown={auClavier}
          className="cp-onglets"
          style={{ "--rang": rang } as React.CSSProperties}
        >
          <span aria-hidden className="cp-onglets-pastille" />
          {REGLAGES.map(({ id, label, Icone }, i) => {
            const choisi = onglet === id;
            return (
              <button
                key={id}
                ref={(el) => {
                  boutons.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`onglet-${id}`}
                aria-selected={choisi}
                aria-controls={`volet-${id}`}
                tabIndex={choisi ? 0 : -1}
                onClick={() => setOnglet(id)}
                className={`cp-onglet${choisi ? " cp-onglet-choisi" : ""}`}
              >
                <Icone className="h-[17px] w-[17px]" />
                {label}
              </button>
            );
          })}
        </div>

        {/* Les deux volets restent montés : démonter l'Apparence relancerait
            la lecture des préférences et effacerait son « Enregistré ». */}
        <div
          role="tabpanel"
          id="volet-profil"
          aria-labelledby="onglet-profil"
          className={onglet === "profil" ? "" : "hidden"}
        >
          {profil}
        </div>
        <div
          role="tabpanel"
          id="volet-apparence"
          aria-labelledby="onglet-apparence"
          className={onglet === "apparence" ? "" : "hidden"}
        >
          {apparence}
        </div>
      </div>
    </div>
  );
}
