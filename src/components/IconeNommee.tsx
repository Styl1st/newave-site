/**
 * Une icône de la barre du haut suivie de son nom, qui s'ouvre au survol
 * (`.li-survol`) ou reste ouvert (`.li-ouvert`). Même dessin que les liens
 * de pages (`LiensIcones`), pour que la droite de la barre parle la même
 * langue que la gauche.
 */
export const DESSINS_BARRE = {
  loupe: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.6-3.6",
  coeur:
    "M12 20s-7-4.4-8.6-8.8C2.3 8 4.2 5 7.3 5c1.9 0 3.2 1 4.7 2.8C13.5 6 14.8 5 16.7 5c3.1 0 5 3 3.9 6.2C19 15.6 12 20 12 20z",
  boutique: "M4 9l1.5-5h13L20 9M4 9h16M4 9v11h16V9M9 20v-6h6v6",
  plus: "M12 5v14M5 12h14",
  personne: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
};

export default function IconeNommee({ dessin, label }: { dessin: string; label: string }) {
  return (
    <>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d={dessin} />
      </svg>
      <span className="li-nom" aria-hidden>
        <span>{label}</span>
      </span>
    </>
  );
}
