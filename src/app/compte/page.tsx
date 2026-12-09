import type { Metadata } from "next";
import { LienReinitialisation, MonCompteForm } from "@/components/AccountForms";
import CompteEcran, { type Espace } from "@/components/CompteEcran";
import SuppressionCompte from "@/components/SuppressionCompte";
import ThemePicker from "@/components/ThemePicker";
import ProfilForum from "@/components/forum/ProfilForum";
import { moiForum } from "@/lib/forum-queries";
import { photoSure } from "@/lib/forum";
import { requireUser } from "@/lib/auth";
import { lireApparenceDuCompte } from "@/lib/apparence";
import { ROLE_LABEL } from "@/lib/types";
import { getManagedBrands } from "@/lib/brand-space";
import { getFavoriteBrands } from "@/lib/favorites";

export const metadata: Metadata = { title: "Mon compte" };
export const dynamic = "force-dynamic";

export default async function ComptePage() {
  const profile = await requireUser();
  const [brands, favorites, apparence, forum] = await Promise.all([
    getManagedBrands(),
    getFavoriteBrands(),
    lireApparenceDuCompte(),
    moiForum(),
  ]);

  const isAdmin = profile.role === "admin";

  /*
   * UNE SEULE LISTE, ET UN SEUL ENDROIT QUI LA REND.
   *
   * Elle se rendait deux fois : en cartes dans le volet Profil, puis en
   * lignes dans le rail. Les mêmes trois liens, l'un sous l'autre, à
   * deux endroits de la même page — dont un qu'il fallait faire défiler
   * pour voir. C'est ce que ce chantier corrige : `CompteEcran` en tire
   * des tuiles au doigt, des lignes de rail au grand écran, et les deux
   * formes ne coexistent jamais.
   */
  const espaces: Espace[] = (
    [
      {
        href: "/favoris",
        label: "Marques suivies",
        note: favorites.length
          ? `${favorites.length} marque${favorites.length > 1 ? "s" : ""}`
          : "Aucune pour l'instant",
        compte: favorites.length,
        icone: "favoris",
        show: true,
      },
      {
        href: "/espace-marque",
        label: "Espace marque",
        note: brands.length
          ? `${brands.length} marque${brands.length > 1 ? "s" : ""} à gérer`
          : "Aucune marque rattachée",
        compte: brands.length,
        icone: "marque",
        show: brands.length > 0 || isAdmin || profile.role === "createur",
      },
      {
        href: "/admin",
        label: "Administration",
        note: "Posts, marques, candidatures",
        compte: null,
        icone: "admin",
        show: isAdmin,
      },
    ] satisfies (Espace & { show: boolean })[]
  )
    .filter((r) => r.show)
    .map((r) => ({
      href: r.href,
      label: r.label,
      note: r.note,
      compte: r.compte,
      icone: r.icone,
    }));

  const initiale =
    (profile.display_name ?? profile.email ?? "?").trim().charAt(0).toUpperCase() || "?";
  const role = profile.role !== "membre" ? ROLE_LABEL[profile.role] : null;
  const photo = photoSure(profile.avatar_url);

  /* ---------------- « Mon compte » : nom, adresse, mot de passe ---------------- */
  const pageMonCompte = (
    <div className="flex flex-col gap-5">
      {/* Le nom part en base, l'adresse part dans Supabase Auth, et les
          deux n'échouent pas ensemble : c'est tout le soin qu'il y a
          dans `MonCompteForm`. */}
      <MonCompteForm
        nomActuel={profile.display_name ?? ""}
        emailActuel={profile.email ?? null}
      />

      {/* Seulement une fois la migration 37 passée : avant, les colonnes
          n'existent pas et le formulaire échouerait à l'envoi. */}
      {forum?.pret && (
        <ProfilForum handle={forum.handle} ville={forum.ville} bio={forum.bio} />
      )}

      {/* ---------- mot de passe ----------
          Une ligne, et non un formulaire : il n'y a rien à saisir ici,
          seulement un lien à demander. */}
      <section className="glass rise rise-3 p-4 sm:p-[26px]">
        <h2 className="m-0 text-[17px] font-extrabold text-white">Mot de passe</h2>
        {/* La colonne du premier palier est écrite, pas implicite : voir
            le commentaire de `CompteEcran`. */}
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-[26px]">
          <div>
            <p className="m-0 text-[13.5px] leading-relaxed text-white/70">
              On t&apos;envoie un lien : il faut accéder à ta boîte mail pour aller au
              bout.
            </p>
            <p className="m-0 mt-2 text-[13px] leading-relaxed text-white/55">
              Inscrit avec Google ? C&apos;est aussi par là qu&apos;on t&apos;en donne un.
            </p>
          </div>
          {profile.email && <LienReinitialisation email={profile.email} />}
        </div>
      </section>

      {/* Elle a besoin de l'adresse : c'est ce qu'on fait recopier pour
          confirmer. Voir `SuppressionCompte`. */}
      {profile.email && <SuppressionCompte email={profile.email} />}
    </div>
  );

  /* ---------------- « Apparence » ---------------- */
  const pageApparence = (
    <div className="flex flex-col gap-4">
      {/* Au doigt, l'aperçu de `ThemePicker` tient ce rôle : il montre
          l'ambiance au lieu de la nommer, et il ne défile pas. Répéter
          un titre au-dessus lui prendrait sa place. */}
      <div className="rise rise-1 hidden lg:block">
        <h2 className="m-0 text-[17px] font-extrabold text-white">Apparence</h2>
        <p className="m-0 mt-2 text-[13.5px] leading-relaxed text-white/70">
          Le fond du site, à ton goût. Le réglage est rangé avec ton compte : il te suit
          d&apos;un appareil à l&apos;autre, et personne d&apos;autre ne le voit.
        </p>
      </div>
      <ThemePicker duCompte={apparence} connecte />
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-3xl px-[var(--pad)] py-7 sm:py-11">
      <CompteEcran
        espaces={espaces}
        identite={{
          id: profile.id,
          nom: profile.display_name ?? "Mon compte",
          email: profile.email ?? null,
          initiale,
          photo,
          role,
        }}
        profil={pageMonCompte}
        apparence={pageApparence}
      />
    </div>
  );
}
