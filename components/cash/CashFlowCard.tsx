"use client";

/**
 * LA CARTE D'UN SEAU DE CAISSE — un chiffre, sa part, et un clic pour le détail.
 *
 * Ce n'est pas un graphique : une poignée de totaux se lit en cartes de
 * chiffres, pas en histogramme. La barre n'est donc pas un graphe mais un
 * JAUGE — la part de ce seau dans le plus lourd de son bloc — avec sa piste
 * tracée dans un ton clair de la même teinte, pour que l'état se lise sur
 * toute la largeur et non seulement sur le remplissage.
 *
 * LE CHIFFRE EST CLIQUABLE, et c'est tout l'intérêt : un total qu'on ne peut
 * pas ouvrir est un total qu'on doit croire. Celui-ci rend les mouvements qui
 * le composent, un par un.
 */

import { motion } from "framer-motion";
import { ChevronRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { formatDA } from "@/lib/utils";
import type { CashFlow } from "@/lib/cash";

export function CashFlowCard({
  icon: Icon,
  label,
  hint,
  amount,
  count,
  flow,
  /** la part du seau dans le plus lourd de son bloc, de 0 à 1 */
  share,
  /** la part du seau dans le total de son bloc, en pourcentage affiché */
  weight,
  onClick,
  index = 0,
}: {
  icon: LucideIcon;
  label: string;
  hint: string;
  amount: number;
  count: number;
  flow: CashFlow;
  share: number;
  weight: number;
  onClick: () => void;
  index?: number;
}) {
  const inbound = flow === "in";
  const ink = inbound ? "text-success" : "text-danger";
  const fill = inbound ? "bg-success" : "bg-danger";
  const track = inbound ? "bg-success/15" : "bg-danger/15";
  const tile = inbound
    ? "bg-success/10 text-success ring-success/20"
    : "bg-danger/10 text-danger ring-danger/20";

  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.035, 0.3), duration: 0.28 }}
      aria-label={`${label} — ${formatDA(amount)}, ${count} mouvement(s). Voir le détail.`}
      className="group relative cursor-pointer overflow-hidden rounded-2xl border border-line bg-surface p-4 text-start card-shadow transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {/* Le libellé en casse de phrase : une carte de chiffre n'est pas un
              titre de section, et les capitales serrées se lisent mal. */}
          <span className="block text-[11px] font-semibold leading-tight text-muted">
            {label}
          </span>
          {/* Le signe, TOUJOURS : c'est lui qui dit le sens, pas la couleur. */}
          <strong className={`mt-1.5 block text-xl font-extrabold leading-none ${ink}`}>
            {inbound ? "+" : "−"}
            {formatDA(amount)}
          </strong>
        </div>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 ${tile}`}
          aria-hidden="true"
        >
          <Icon className="h-4 w-4" strokeWidth={2} />
        </span>
      </div>

      {/* LA JAUGE — la part de ce seau dans le plus lourd de son bloc. */}
      <div
        className={`mt-3 h-1.5 w-full overflow-hidden rounded-full ${track}`}
        aria-hidden="true"
      >
        <span
          className={`block h-full rounded-full ${fill} transition-[width] duration-500 motion-reduce:transition-none`}
          style={{ width: `${Math.max(amount > 0 ? 3 : 0, Math.round(share * 100))}%` }}
        />
      </div>

      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="truncate text-[10px] leading-tight text-muted">
          {count === 0 ? "Aucun mouvement" : `${count} mouvement${count > 1 ? "s" : ""}`}
          {amount > 0 && ` · ${weight}% du bloc`}
        </span>
        <span className="flex shrink-0 items-center gap-0.5 text-[10px] font-bold text-accent-ink opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          Détail <ChevronRight className="h-3 w-3" />
        </span>
      </div>

      <span className="sr-only">{hint}</span>
    </motion.button>
  );
}
