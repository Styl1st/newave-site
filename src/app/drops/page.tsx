import type { Metadata } from "next";
import Link from "next/link";
import ProductCard from "@/components/ProductCard";
import { getDerniersDrops } from "@/lib/queries";
import type { Drop } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Ça vient de tomber",
  description:
    "Les nouvelles pièces des marques indépendantes, repérées chaque nuit : qui a droppé quoi, jour par jour.",
};

export const revalidate = 1800;

const PARIS = "Europe/Paris";

/** « Aujourd'hui », « Hier », sinon « mardi 2 décembre ». */
function nomDuJour(jour: string): string {
  const auj = new Intl.DateTimeFormat("en-CA", { timeZone: PARIS }).format(new Date());
  const hier = new Intl.DateTimeFormat("en-CA", { timeZone: PARIS }).format(new Date(Date.now() - 864e5));
  if (jour === auj) return "Aujourd'hui";
  if (jour === hier) return "Hier";
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(
    new Date(`${jour}T12:00:00Z`)
  );
}

/** Les drops rangés par jour, dans l'ordre où la base les rend. */
function parJour(drops: Drop[]): [string, Drop[]][] {
  const jours = new Map<string, Drop[]>();
  for (const d of drops) jours.set(d.jour, [...(jours.get(d.jour) ?? []), d]);
  return [...jours];
}

export default async function DropsPage() {
  const drops = await getDerniersDrops();
  const jours = parJour(drops);

  return (
    <div className="mx-auto w-full max-w-6xl px-[var(--pad)] py-4 sm:py-7">
      <header className="sw-entete">
        <p className="eyebrow rise m-0">Les drops</p>
        <h1 className="pj-titre sw-titre rise rise-1 m-0 mt-2">
          Ça vient de <span className="ap-plein">tomber</span>
        </h1>
        <p className="rise rise-2 m-0 mt-3 text-[14.5px] leading-relaxed text-white/85">
          Chaque nuit, on relit le catalogue de toutes les marques. Ce qui n&apos;y était pas la veille arrive ici.
        </p>
      </header>

      {jours.length === 0 && (
        <p className="rise rise-3 mt-10 text-center text-white/75">
          Rien de neuf ces deux dernières semaines. Repasse demain matin.
        </p>
      )}

      {jours.map(([jour, dropsDuJour]) => (
        <section key={jour} className="dr-jour rise rise-3">
          <h2 className="dr-date">{nomDuJour(jour)}</h2>
          {dropsDuJour.map((d) => (
            <article key={d.brand_id} className="dr-drop">
              <Link href={`/marques/${d.brand_slug}`} className="dr-marque">
                {d.logo_url && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={d.logo_url} loading="lazy" alt="" className="dr-logo" />
                )}
                <span className="dr-nom">{d.brand_name}</span>
                <span className="dr-compte">
                  {d.total} {d.total > 1 ? "nouvelles pièces" : "nouvelle pièce"}
                </span>
              </Link>
              <div className="dr-rail sans-ascenseur">
                {d.pieces.map((p) => (
                  <div key={p.id} className="dr-piece">
                    <ProductCard product={p} brandSlug={d.brand_slug} nue />
                  </div>
                ))}
                {d.total > d.pieces.length && (
                  <Link href={`/marques/${d.brand_slug}`} className="dr-suite">
                    + {d.total - d.pieces.length}
                    <span>voir tout</span>
                  </Link>
                )}
              </div>
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}
