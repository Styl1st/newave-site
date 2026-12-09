"use client";

import Link from "next/link";
import IconeNommee, { DESSINS_BARRE } from "./IconeNommee";
import { usePathname } from "next/navigation";
import { estPageConnexion } from "@/lib/page-connexion";

/**
 * La pastille « Connexion » de la barre, au téléphone.
 *
 * Elle s'efface sur la page de connexion : la page entière propose
 * déjà ce geste, et la pastille blanche en haut d'écran faisait un
 * deuxième bouton pour la même chose. Sur ordinateur, « Connexion »
 * est un onglet de la barre (`LienNav`) et reste allumé comme les
 * autres pour dire où l'on est.
 */
export default function BoutonConnexion() {
  const chemin = usePathname();
  if (estPageConnexion(chemin)) return null;

  return (
    // Comme sur ordinateur : l'icône et son nom, sans pilule blanche.
    <Link href="/connexion" aria-label="Connexion" className="li-lien li-ouvert">
      <IconeNommee dessin={DESSINS_BARRE.personne} label="Connexion" />
    </Link>
  );
}
