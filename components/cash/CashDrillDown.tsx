"use client";

/**
 * =============================================================================
 *  CE QU'IL Y A DERRIÈRE UN TOTAL
 * =============================================================================
 *
 *  Un total qu'on ne peut pas ouvrir est un total qu'il faut croire. Les cartes
 *  de la caisse en affichaient neuf, et aucune ne disait de quels mouvements
 *  elle était faite : pour vérifier « 128 400 DA d'encaissements », il fallait
 *  retourner au journal, refaire le filtre à la main et compter.
 *
 *  Cette boîte est la réponse. Elle rend, pour n'importe quel sous-ensemble de
 *  mouvements : ses trois totaux, sa répartition par TYPE, sa répartition par
 *  RUBRIQUE, sa répartition par CAISSE, et la liste complète des mouvements —
 *  chacun avec sa pièce justificative et le solde de la caisse après lui.
 *
 *  Elle ne recalcule rien d'elle-même : les totaux viennent de `lib/cash`, et le
 *  solde après chaque ligne du cumul réel de tout l'historique. C'est ce qui
 *  garantit que la somme lue ici est, au centime, celle de la carte cliquée.
 */

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowDownLeft, ArrowUpRight, Scale, Search, Tag, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/SearchInput";
import { CaisseBadge, CashTypeBadge } from "@/components/cash/CashBadges";
import { formatDA } from "@/lib/utils";
import { formatDateFr } from "@/lib/helpers";
import {
  caisseOf,
  cashSearchText,
  cashTotals,
  cashTypeLabel,
  matchesCashSearch,
} from "@/lib/cash";
import type { CashCategory, CashTransaction, CashTxType } from "@/lib/types";

export interface CashDrillDownProps {
  open: boolean;
  onClose: () => void;
  /** le titre de la carte cliquée */
  title: string;
  /** ce qu'elle compte, en une phrase */
  hint?: string;
  icon?: LucideIcon;
  transactions: CashTransaction[];
  /** le solde réel de la caisse après chaque mouvement, par identifiant */
  balances: Map<string, number>;
  /** la pièce derrière un mouvement — chevalier, carte, dépense, règlement */
  detailOf: (tx: CashTransaction) => string;
  /** le détail + ce que la recherche doit trouver sans l'afficher (téléphones, parent) */
  searchDetailOf?: (tx: CashTransaction) => string;
  categories: CashCategory[];
  /** la période que la carte couvrait, dite en clair sous le titre */
  periodLabel?: string;
}

type Split = { key: string; label: string; count: number; net: number; inflow: number; outflow: number };

function splitBy(
  rows: CashTransaction[],
  keyOf: (tx: CashTransaction) => { key: string; label: string },
): Split[] {
  const map = new Map<string, Split>();
  for (const tx of rows) {
    const { key, label } = keyOf(tx);
    let row = map.get(key);
    if (!row) {
      row = { key, label, count: 0, net: 0, inflow: 0, outflow: 0 };
      map.set(key, row);
    }
    row.count += 1;
    row.net += tx.amount;
    if (tx.amount >= 0) row.inflow += tx.amount;
    else row.outflow += -tx.amount;
  }
  return [...map.values()].sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
}

export function CashDrillDown({
  open,
  onClose,
  title,
  hint,
  icon: Icon = Scale,
  transactions,
  balances,
  detailOf,
  searchDetailOf,
  categories,
  periodLabel,
}: CashDrillDownProps) {
  const [query, setQuery] = useState("");

  /** La liste, du plus récent au plus ancien — l'ordre dans lequel on relit
   *  une caisse. Le solde affiché reste celui du cumul RÉEL, pas de la liste. */
  const rows = useMemo(() => {
    const q = query.trim();
    return transactions
      .filter((tx) => !q || matchesCashSearch(cashSearchText(tx, categories, (searchDetailOf ?? detailOf)(tx)), q))
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, categories, query]);

  const totals = cashTotals(rows);
  const all = cashTotals(transactions);

  const byType = useMemo(
    () => splitBy(rows, (tx) => ({ key: tx.type, label: cashTypeLabel(tx.type) })),
    [rows],
  );
  const byCategory = useMemo(
    () =>
      splitBy(rows, (tx) => {
        const cat = tx.categoryId ? categories.find((c) => c.id === tx.categoryId) : undefined;
        return { key: cat?.id ?? "", label: cat?.name ?? "Non classé" };
      }),
    [rows, categories],
  );
  const byCaisse = useMemo(
    () =>
      splitBy(rows, (tx) => ({
        key: caisseOf(tx),
        label: caisseOf(tx) === "secondary" ? "Caisse secondaire" : "Caisse générale",
      })),
    [rows],
  );

  const categoryName = (id?: string) =>
    id ? categories.find((c) => c.id === id)?.name ?? "" : "";

  return (
    <Modal open={open} onClose={onClose} title={title} wide>
      <div className="space-y-4">
        {/* ---- L'EN-TÊTE : ce que la carte comptait, et sur quelle période ---- */}
        <div className="flex items-start gap-3 rounded-2xl border border-line bg-canvas/50 p-3.5">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 ring-1 ring-accent/25"
            aria-hidden="true"
          >
            <Icon className="h-5 w-5 text-accent-ink" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            {hint && <p className="text-xs leading-relaxed text-ink">{hint}</p>}
            {periodLabel && (
              <p className="mt-0.5 text-[11px] text-muted">Période lue : {periodLabel}</p>
            )}
          </div>
        </div>

        {/* ---- LES TROIS TOTAUX ---- */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-success/25 bg-success/5 p-3">
            <span className="flex items-center gap-1 text-[10px] font-bold text-muted">
              <ArrowUpRight className="h-3 w-3 text-success" /> Entrées
            </span>
            <strong className="mt-1 block text-base font-extrabold text-success">
              +{formatDA(totals.inflow)}
            </strong>
          </div>
          <div className="rounded-xl border border-danger/25 bg-danger/5 p-3">
            <span className="flex items-center gap-1 text-[10px] font-bold text-muted">
              <ArrowDownLeft className="h-3 w-3 text-danger" /> Sorties
            </span>
            <strong className="mt-1 block text-base font-extrabold text-danger">
              −{formatDA(totals.outflow)}
            </strong>
          </div>
          <div className="rounded-xl border border-line bg-canvas/50 p-3">
            <span className="flex items-center gap-1 text-[10px] font-bold text-muted">
              <Scale className="h-3 w-3 text-accent-ink" /> Net
            </span>
            <strong
              className={`mt-1 block text-base font-extrabold ${
                totals.net >= 0 ? "text-ink" : "text-danger"
              }`}
            >
              {totals.net > 0 ? "+" : ""}
              {formatDA(totals.net)}
            </strong>
          </div>
        </div>

        {/* ---- LES RÉPARTITIONS ----
             Par type, par rubrique, par caisse. Chacune ne s'affiche que
             lorsqu'elle a quelque chose à dire : une répartition à une seule
             ligne répète le total au lieu de l'expliquer. */}
        <div className="grid gap-3 sm:grid-cols-2">
          {byType.length > 1 && <SplitList title="Par type de mouvement" rows={byType} />}
          {byCategory.length > 1 && (
            <SplitList title="Par rubrique" rows={byCategory} icon={Tag} />
          )}
          {byCaisse.length > 1 && <SplitList title="Par caisse d'origine" rows={byCaisse} />}
        </div>

        {/* ---- LA RECHERCHE DANS LE SOUS-ENSEMBLE ---- */}
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3 text-muted">
            <Search className="h-4 w-4" />
          </span>
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Chercher dans ces mouvements — libellé, type, rubrique, pièce, montant…"
            className="h-9 rounded-xl ps-9 pe-9 text-xs"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Effacer la recherche"
              className="absolute inset-y-0 end-0 flex cursor-pointer items-center pe-3 text-muted hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* ---- LA LISTE COMPLÈTE ---- */}
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[820px] text-start text-[11px]">
            <thead className="bg-canvas/60">
              <tr className="text-[9px] font-bold uppercase tracking-wider text-muted">
                <th className="p-2.5">Date &amp; heure</th>
                <th className="p-2.5">Type</th>
                <th className="p-2.5">Libellé</th>
                <th className="p-2.5">Pièce / rubrique</th>
                <th className="p-2.5">Caisse</th>
                <th className="p-2.5 text-end">Montant</th>
                <th
                  className="p-2.5 text-end"
                  title="Le solde réel de la caisse après ce mouvement, cumulé sur tout l'historique — pas sur les seules lignes de cette liste."
                >
                  Solde après
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center italic text-muted">
                    {transactions.length === 0
                      ? "Aucun mouvement dans ce total sur la période affichée."
                      : "Aucun mouvement ne correspond à cette recherche."}
                  </td>
                </tr>
              ) : (
                rows.map((tx) => {
                  const detail = detailOf(tx);
                  const cat = categoryName(tx.categoryId);
                  const balance = balances.get(tx.id);
                  return (
                    <tr key={tx.id} className="hover:bg-canvas/40">
                      <td className="p-2.5 font-mono text-[10px] text-muted">
                        <span className="block font-semibold text-ink">
                          {formatDateFr(tx.date.slice(0, 10))}
                        </span>
                        <span className="block">{tx.date.slice(11, 16) || "—"}</span>
                      </td>
                      <td className="p-2.5">
                        <CashTypeBadge type={tx.type} />
                      </td>
                      <td className="max-w-[240px] p-2.5 font-semibold text-ink">
                        {tx.description || "—"}
                      </td>
                      <td className="max-w-[240px] p-2.5 text-[10px] leading-snug text-muted">
                        {detail || (cat ? "" : <span className="italic opacity-70">—</span>)}
                        {cat && (
                          <span className="mt-0.5 flex items-center gap-1 font-semibold text-accent-ink">
                            <Tag className="h-2.5 w-2.5" /> {cat}
                          </span>
                        )}
                      </td>
                      <td className="p-2.5">
                        <CaisseBadge tx={tx} />
                      </td>
                      <td
                        className={`p-2.5 text-end font-mono font-extrabold tabular-nums ${
                          tx.amount >= 0 ? "text-success" : "text-danger"
                        }`}
                      >
                        {tx.amount >= 0 ? "+" : "−"}
                        {formatDA(Math.abs(tx.amount))}
                      </td>
                      <td className="p-2.5 text-end font-mono tabular-nums text-muted">
                        {balance == null ? "—" : formatDA(balance)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <p className="text-[10px] leading-relaxed text-muted">
          {rows.length} mouvement(s) affiché(s)
          {rows.length !== transactions.length && ` sur ${transactions.length}`} ·{" "}
          <strong className="text-ink">{formatDA(all.net)}</strong> au net pour ce total.{" "}
          La colonne « solde après » donne le solde RÉEL de la caisse à cet instant, cumulé sur
          tout l&apos;historique — c&apos;est pourquoi il ne part pas du montant de la première
          ligne.
        </p>
      </div>
    </Modal>
  );
}

/**
 * UNE RÉPARTITION — un nom, une jauge, un montant par ligne.
 *
 * Les jauges partagent la MÊME échelle (la ligne la plus lourde), sans quoi
 * deux barres pleines vaudraient des sommes différentes et la comparaison
 * mentirait. Le nom est écrit en clair sur chaque ligne : la jauge illustre le
 * rapport, elle ne porte pas l'identité.
 */
function SplitList({
  title,
  rows,
  icon: Icon,
}: {
  title: string;
  rows: Split[];
  icon?: LucideIcon;
}) {
  const scale = Math.max(...rows.map((r) => Math.abs(r.net)), 1);
  return (
    <div className="rounded-xl border border-line bg-canvas/40 p-3">
      <h5 className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
        {Icon && <Icon className="h-3 w-3 text-accent-ink" />} {title}
      </h5>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <motion.div
            key={r.key || "none"}
            initial={{ opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: Math.min(i * 0.03, 0.2), duration: 0.22 }}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate text-[11px] font-semibold text-ink">
                {r.label} <span className="font-normal text-muted">({r.count})</span>
              </span>
              <span
                className={`shrink-0 font-mono text-[11px] font-extrabold tabular-nums ${
                  r.net >= 0 ? "text-success" : "text-danger"
                }`}
              >
                {r.net >= 0 ? "+" : "−"}
                {formatDA(Math.abs(r.net))}
              </span>
            </div>
            <div
              className={`mt-1 h-1 w-full overflow-hidden rounded-full ${
                r.net >= 0 ? "bg-success/15" : "bg-danger/15"
              }`}
              aria-hidden="true"
            >
              <span
                className={`block h-full rounded-full ${r.net >= 0 ? "bg-success" : "bg-danger"}`}
                style={{ width: `${Math.max(3, Math.round((Math.abs(r.net) / scale) * 100))}%` }}
              />
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/** Le type d'un mouvement, exporté pour les écrans qui en dressent la liste. */
export type { CashTxType };
