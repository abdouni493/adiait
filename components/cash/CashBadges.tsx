"use client";

/**
 * LES PASTILLES DE LA CAISSE — le type d'un mouvement, et la caisse qui l'a saisi.
 *
 * Elles étaient écrites dans l'écran de caisse, dans un objet posé au milieu du
 * composant. La boîte de détail en avait besoin elle aussi : sans les sortir
 * ici, les deux auraient tenu chacune sa liste de libellés et de couleurs, et
 * un type ajouté d'un côté aurait manqué de l'autre.
 *
 * SUR LES COULEURS. Le sens d'un mouvement — ce qui entre, ce qui sort — ne
 * repose JAMAIS sur la seule couleur : le vert et le rouge sont, sous
 * deutéranopie, deux gris voisins (ΔE 4,2 — mesuré, pas supposé). Chaque
 * pastille porte donc son libellé en clair, chaque montant son signe, et les
 * cartes sont rangées en deux blocs titrés. La couleur confirme ; elle ne dit
 * rien seule.
 */

import type { CashTransaction, CashTxType } from "@/lib/types";
import { CASH_TYPE_META, caisseOf, cashTypeLabel } from "@/lib/cash";
import type { CashBucketId } from "@/lib/cash";

/** Le ton d'une pastille, décidé par le SEAU du type — jamais type par type,
 *  sinon un type ajouté arriverait sans couleur. */
const BUCKET_TONE: Record<CashBucketId, string> = {
  student_in: "bg-accent/12 text-accent-ink ring-accent/30",
  manual_in: "bg-success/12 text-success ring-success/30",
  stable_in: "bg-success/10 text-success ring-success/25",
  other_debt_in: "bg-success/10 text-success ring-success/25",
  teacher_out: "bg-warning/12 text-warning ring-warning/30",
  expense_out: "bg-danger/12 text-danger ring-danger/30",
  manual_out: "bg-danger/10 text-danger ring-danger/25",
  stable_out: "bg-warning/10 text-warning ring-warning/25",
  student_debt: "bg-danger/14 text-danger ring-danger/35",
};

export function cashBucketTone(bucket: CashBucketId): string {
  return BUCKET_TONE[bucket] ?? "bg-canvas text-muted ring-line";
}

/** La pastille du type d'un mouvement. */
export function CashTypeBadge({
  type,
  short = false,
}: {
  type: CashTxType | string;
  short?: boolean;
}) {
  const meta = CASH_TYPE_META[type as CashTxType];
  const tone = meta ? cashBucketTone(meta.bucket) : "bg-canvas text-muted ring-line";
  return (
    <span
      title={cashTypeLabel(type)}
      className={`inline-flex items-center whitespace-nowrap rounded-lg px-2 py-0.5 text-[10px] font-bold ring-1 ${tone}`}
    >
      {short && meta ? meta.short : cashTypeLabel(type)}
    </span>
  );
}

/**
 * LA CAISSE D'ORIGINE.
 *
 * Un mouvement sans caisse est antérieur à la caisse secondaire : il appartient
 * à la générale, et c'est ce qu'on affiche — plutôt qu'une case vide qui
 * laisserait croire à une donnée manquante.
 */
export function CaisseBadge({ tx }: { tx: CashTransaction }) {
  const secondary = caisseOf(tx) === "secondary";
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-lg px-2 py-0.5 text-[10px] font-bold ring-1 ${
        secondary
          ? "bg-accent/12 text-accent-ink ring-accent/30"
          : "bg-canvas text-muted ring-line"
      }`}
    >
      {secondary ? "Secondaire" : "Générale"}
    </span>
  );
}
