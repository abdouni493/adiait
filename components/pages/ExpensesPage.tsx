"use client";

/**
 * =============================================================================
 *  LES DÉPENSES DU CLUB
 * =============================================================================
 *
 *  Une dépense et sa sortie de caisse sont une seule et même chose vue de deux
 *  écrans. Cet écran les écrivait SÉPARÉMENT et n'en corrigeait qu'une :
 *
 *   1. LA SORTIE DE CAISSE ÉTAIT DATÉE DU JOUR DE LA SAISIE, pas de celui de la
 *      dépense. Une facture de mars enregistrée en avril pesait sur avril dans
 *      la caisse et sur mars dans le registre : deux totaux qui ne pouvaient
 *      plus tomber d'accord.
 *   2. MODIFIER UNE DÉPENSE NE TOUCHAIT PAS LA CAISSE. Corriger 9 500 en 11 200
 *      laissait la caisse sur 9 500, pour toujours.
 *   3. SUPPRIMER UNE DÉPENSE LAISSAIT SA SORTIE DERRIÈRE ELLE — une dépense que
 *      la caisse réclamait et que le registre ne connaissait plus.
 *   4. UNE CATÉGORIE NE POUVAIT QUE NAÎTRE : ni renommage, ni suppression. Une
 *      faute de frappe restait en place pour toujours.
 *
 *  Les trois premières sont réglées dans `saveExpense` / `deleteExpense` — un
 *  seul endroit écrit les deux lignes, appariées par un identifiant dérivé
 *  (`csh-exp-…`) plutôt que par un rapprochement date + montant. La quatrième
 *  l'est par le gestionnaire de catégories, posé SUR cet écran.
 */

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { useData } from "@/lib/store/data";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input, Select } from "@/components/ui/SearchInput";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { ExpenseCategoryManager } from "@/components/expenses/ExpenseCategoryManager";
import { useToast } from "@/lib/store/toast";
import {
  ArrowDownLeft,
  Calendar,
  CircleHelp,
  Edit,
  Landmark,
  Receipt,
  Scale,
  Search,
  Tag,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Expense } from "@/lib/types";
import { inRange, localDay, pairExpenseCash, periodRange } from "@/lib/cash";
import type { CashPeriod } from "@/lib/cash";
import { formatDateFr } from "@/lib/helpers";
import { formatDA, money } from "@/lib/utils";
import { useCan } from "@/lib/usePermissions";

const PERIOD_CHIPS: Array<{ id: CashPeriod; label: string }> = [
  { id: "all", label: "Tout l'historique" },
  { id: "today", label: "Aujourd'hui" },
  { id: "week", label: "7 derniers jours" },
  { id: "month", label: "Ce mois-ci" },
  { id: "year", label: "Cette année" },
  { id: "custom", label: "Période personnalisée" },
];

const PERIOD_LABEL: Record<CashPeriod, string> = {
  all: "tout l'historique",
  today: "aujourd'hui",
  week: "les 7 derniers jours",
  month: "ce mois-ci",
  year: "cette année",
  custom: "période personnalisée",
};

type SortId = "date_desc" | "date_asc" | "amount_desc" | "amount_asc" | "name_asc";

export function ExpensesPage() {
  const can = useCan("expenses");
  const db = useData();
  const { expenses, categories, cash, saveExpense, deleteExpense } = db;
  const addToast = useToast((s) => s.addToast);

  // ---- la lecture ----------------------------------------------------------
  /** "" = toutes · "__none" = celles sans catégorie · sinon un identifiant */
  const [categoryFilter, setCategoryFilter] = useState("");
  const [period, setPeriod] = useState<CashPeriod>("all");
  const [customStart, setCustomStart] = useState(localDay());
  const [customEnd, setCustomEnd] = useState(localDay());
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortId>("date_desc");

  // ---- la saisie -----------------------------------------------------------
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState<number>(0);
  const [date, setDate] = useState(localDay());

  const categoryName = (cid?: string) =>
    cid ? categories.find((c) => c.id === cid)?.name ?? "Catégorie supprimée" : "Non classée";

  const range = useMemo(
    () => periodRange(period, customStart, customEnd),
    [period, customStart, customEnd],
  );

  /**
   * LES DÉPENSES LUES — filtrées, cherchées, triées.
   *
   * La liste n'était NI filtrée par date, NI cherchable, NI triée : elle sortait
   * dans l'ordre d'insertion, ce qui n'est l'ordre de rien dès qu'une dépense
   * est antidatée.
   */
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = expenses.filter((e) => {
      if (!inRange(e.date, range)) return false;
      if (categoryFilter === "__none") {
        if (e.categoryId && categories.some((c) => c.id === e.categoryId)) return false;
      } else if (categoryFilter && e.categoryId !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return [e.name, categoryName(e.categoryId), String(e.amount), e.date.slice(0, 10)]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });

    const sorted = list.slice();
    switch (sort) {
      case "date_asc":
        sorted.sort((a, b) => a.date.localeCompare(b.date));
        break;
      case "amount_desc":
        sorted.sort((a, b) => b.amount - a.amount);
        break;
      case "amount_asc":
        sorted.sort((a, b) => a.amount - b.amount);
        break;
      case "name_asc":
        sorted.sort((a, b) => a.name.localeCompare(b.name));
        break;
      default:
        sorted.sort((a, b) => b.date.localeCompare(a.date));
    }
    return sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenses, categories, range, categoryFilter, query, sort]);

  /** Les quatre chiffres de l'en-tête : il n'y en avait AUCUN. */
  const stats = useMemo(() => {
    const total = money(rows.reduce((n, e) => n + money(e.amount), 0));
    const priced = rows.filter((e) => e.amount > 0);
    const biggest = rows.reduce<Expense | null>(
      (best, e) => (!best || e.amount > best.amount ? e : best),
      null,
    );
    return {
      total,
      count: rows.length,
      average: priced.length > 0 ? money(total / priced.length) : 0,
      biggest,
      /** Celles qui attendent encore leur facture — notées, pas chiffrées. */
      unpriced: rows.filter((e) => e.amount <= 0).length,
    };
  }, [rows]);

  /**
   * CHAQUE DÉPENSE ET SA SORTIE DE CAISSE, APPARIÉES UNE À UNE.
   *
   * L'appariement est fait POUR TOUTES LES DÉPENSES à la fois, et pas dépense
   * par dépense : lui seul garantit qu'une même sortie n'est pas revendiquée
   * par deux dépenses. Sans cela, trois factures d'eau du même montant
   * pointaient toutes la sortie de septembre, et la colonne annonçait pour une
   * dépense de décembre un mouvement de septembre.
   */
  const pairs = useMemo(() => pairExpenseCash(expenses, cash), [expenses, cash]);

  /**
   * LES DÉPENSES QUE LA CAISSE NE CONNAÎT PAS.
   *
   * Une dépense chiffrée doit avoir sa sortie de caisse. Celles écrites avant
   * que les deux lignes soient appariées peuvent ne pas l'avoir — et l'écran le
   * DIT, plutôt que de laisser deux totaux se contredire en silence. Corriger
   * la dépense (même sans rien changer) écrit la sortie manquante.
   */
  const orphans = useMemo(
    () => rows.filter((e) => e.amount > 0 && !pairs.has(e.id)),
    [rows, pairs],
  );

  const periodLabel =
    period === "custom"
      ? `${formatDateFr(range.from)} → ${formatDateFr(range.to)}`
      : PERIOD_LABEL[period];

  // ---- les gestes ----------------------------------------------------------
  const openCreate = () => {
    setEditing(null);
    setName("");
    setCategoryId(categoryFilter && categoryFilter !== "__none" ? categoryFilter : "");
    setAmount(0);
    setDate(localDay());
    setIsFormOpen(true);
  };

  const openEdit = (exp: Expense) => {
    setEditing(exp);
    setName(exp.name);
    setCategoryId(exp.categoryId ?? "");
    setAmount(exp.amount);
    setDate(exp.date.slice(0, 10));
    setIsFormOpen(true);
  };

  const submit = async () => {
    // Seule la désignation est obligatoire : une dépense se note le jour où
    // elle arrive et se chiffre quand la facture suit.
    if (!name.trim()) {
      addToast({
        type: "danger",
        title: "Saisie incomplète",
        message: "Indiquez au moins la désignation de la dépense.",
      });
      return;
    }
    const res = await saveExpense({
      id: editing?.id,
      name,
      categoryId: categoryId || undefined,
      amount,
      date,
    });
    if (!res.ok) {
      addToast({
        type: "danger",
        title: "Enregistrement refusé",
        message: "La dépense n'a pas pu être enregistrée.",
      });
      return;
    }
    addToast({
      type: "success",
      title: editing ? "Dépense modifiée" : "Dépense enregistrée",
      message:
        amount > 0
          ? `${formatDA(amount)} — ${name.trim()} · la sortie de caisse suit, au ${formatDateFr(date)}.`
          : `${name.trim()} — notée sans montant : aucune sortie de caisse tant qu'elle n'est pas chiffrée.`,
    });
    setIsFormOpen(false);
    setEditing(null);
  };

  const remove = async (exp: Expense) => {
    const paired = pairs.get(exp.id);
    const message = paired
      ? `Supprimer « ${exp.name} » (${formatDA(exp.amount)}) ? Sa sortie de caisse sera reprise du même coup.`
      : `Supprimer « ${exp.name} » ? Aucune sortie de caisse ne lui est rattachée.`;
    if (!confirm(message)) return;
    await deleteExpense(exp.id);
    addToast({
      type: "success",
      title: "Dépense supprimée",
      message: paired
        ? `La caisse a été reprise de ${formatDA(exp.amount)}.`
        : exp.name,
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Receipt}
        title="Dépenses"
        subtitle="Les frais du club — chaque dépense chiffrée sort de la caisse, à sa propre date"
        actions={
          can("create") && (
            <Button onClick={openCreate}>
              <Receipt className="h-4 w-4" /> Nouvelle dépense
            </Button>
          )
        }
      />

      {/* =====================================================================
           LES QUATRE CHIFFRES DE LA PÉRIODE — il n'y en avait aucun.
         ===================================================================== */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          index={0}
          label={`Total dépensé — ${periodLabel}`}
          value={`−${formatDA(stats.total)}`}
          tone="danger"
          icon={ArrowDownLeft}
          foot={`${stats.count} dépense${stats.count > 1 ? "s" : ""}${
            stats.unpriced > 0 ? ` · dont ${stats.unpriced} sans montant` : ""
          }`}
        />
        <StatTile
          index={1}
          label="Dépense moyenne"
          value={formatDA(stats.average)}
          tone="neutral"
          icon={Scale}
          foot="Sur les dépenses chiffrées de la période"
        />
        <StatTile
          index={2}
          label="Plus grosse dépense"
          value={stats.biggest ? formatDA(stats.biggest.amount) : "—"}
          tone="warning"
          icon={TriangleAlert}
          foot={
            stats.biggest
              ? `${stats.biggest.name} · ${formatDateFr(stats.biggest.date.slice(0, 10))}`
              : "Aucune dépense sur la période"
          }
        />
        <StatTile
          index={3}
          label="Catégories déclarées"
          value={String(categories.length)}
          tone="accent"
          icon={Tag}
          foot="Renommables et supprimables ci-dessous"
        />
      </div>

      {/* LES DÉPENSES QUE LA CAISSE IGNORE — dit, jamais tu. */}
      {orphans.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-warning/35 bg-warning/5 p-3.5">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <p className="text-xs leading-relaxed text-ink">
            <strong>
              {orphans.length} dépense(s) chiffrée(s) sans sortie de caisse rattachée
            </strong>{" "}
            ({formatDA(orphans.reduce((n, e) => n + e.amount, 0))}) :{" "}
            {orphans
              .slice(0, 3)
              .map((e) => `« ${e.name} »`)
              .join(", ")}
            {orphans.length > 3 && `, et ${orphans.length - 3} autre(s)`}. Le registre les compte,
            la caisse non — ouvrez-les et enregistrez-les à nouveau pour que la sortie manquante
            soit écrite.
          </p>
        </div>
      )}

      {/* =====================================================================
           LES CATÉGORIES — renommables et supprimables SUR L'ÉCRAN
         ===================================================================== */}
      <ExpenseCategoryManager
        selected={categoryFilter}
        onSelect={setCategoryFilter}
        canEdit={can("edit")}
        canDelete={can("delete")}
        canCreate={can("create")}
      />

      {/* =====================================================================
           LES FILTRES
         ===================================================================== */}
      <div className="rounded-2xl border border-line bg-surface p-3.5 card-shadow">
        <div className="flex flex-wrap items-center gap-1.5">
          {PERIOD_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setPeriod(chip.id)}
              aria-pressed={period === chip.id}
              className={`cursor-pointer rounded-xl border px-3 py-1.5 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
                period === chip.id
                  ? "border-accent/45 bg-accent/15 text-accent-ink"
                  : "border-line text-muted hover:border-accent/30 hover:text-ink"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        {period === "custom" && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            className="mt-3 flex flex-wrap items-end gap-2.5 overflow-hidden border-t border-line pt-3"
          >
            <div>
              <label className="mb-1 block text-[10px] font-bold text-muted">Début</label>
              <Input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-9 rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold text-muted">Fin</label>
              <Input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-9 rounded-xl text-xs"
              />
            </div>
          </motion.div>
        )}

        <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3 text-muted">
              <Search className="h-4 w-4" />
            </span>
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Chercher une dépense — désignation, catégorie, montant, date…"
              className="h-10 rounded-xl ps-9 pe-9 text-xs"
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
          <Select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortId)}
            className="h-10 rounded-xl text-xs sm:w-56"
            aria-label="Ordre de la liste"
          >
            <option value="date_desc">Les plus récentes d&apos;abord</option>
            <option value="date_asc">Les plus anciennes d&apos;abord</option>
            <option value="amount_desc">Les plus grosses d&apos;abord</option>
            <option value="amount_asc">Les plus petites d&apos;abord</option>
            <option value="name_asc">Par désignation (A → Z)</option>
          </Select>
        </div>
      </div>

      {/* =====================================================================
           LA LISTE — tous les détails, et l'état de la sortie de caisse
         ===================================================================== */}
      {rows.length === 0 ? (
        <EmptyState
          icon={Receipt}
          message={
            expenses.length === 0
              ? "Aucune dépense enregistrée"
              : "Aucune dépense ne correspond à ces critères"
          }
          hint={
            expenses.length === 0
              ? "Enregistrez vos factures, achats de fourrage ou frais de maréchalerie : chaque dépense chiffrée sort de la caisse à sa propre date."
              : `Rien sur ${periodLabel} avec ces filtres. Élargissez la période ou effacez la recherche.`
          }
          action={
            can("create") && expenses.length === 0 ? (
              <Button onClick={openCreate}>
                <Receipt className="h-4 w-4" /> Nouvelle dépense
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface card-shadow">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-line bg-canvas/50 text-[10px] font-bold uppercase tracking-wider text-muted">
                  <th className="p-3.5 ps-5">Date</th>
                  <th className="p-3.5">Désignation</th>
                  <th className="p-3.5">Catégorie</th>
                  <th className="p-3.5">Sortie de caisse</th>
                  <th className="p-3.5 text-end">Montant</th>
                  <th className="p-3.5 text-end">Part de la période</th>
                  <th className="w-24 p-3.5 pe-5 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((exp) => {
                  const paired = pairs.get(exp.id);
                  const share =
                    stats.total > 0 ? Math.round((money(exp.amount) / stats.total) * 100) : 0;
                  return (
                    <tr key={exp.id} className="group transition-colors hover:bg-canvas/50">
                      <td className="p-3.5 ps-5 font-mono text-[10px] text-muted">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 shrink-0 text-muted/70" />
                          <span className="font-semibold text-ink">
                            {formatDateFr(exp.date.slice(0, 10))}
                          </span>
                        </div>
                      </td>
                      <td className="max-w-xs p-3.5">
                        <strong className="block text-ink">{exp.name}</strong>
                        {exp.createdByName && (
                          <span className="block text-[10px] text-muted">
                            saisie par {exp.createdByName}
                          </span>
                        )}
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold ring-1 ${
                            exp.categoryId
                              ? "bg-accent/12 text-accent-ink ring-accent/30"
                              : "bg-canvas text-muted ring-line"
                          }`}
                        >
                          <Tag className="h-2.5 w-2.5" /> {categoryName(exp.categoryId)}
                        </span>
                      </td>
                      <td className="p-3.5">
                        {exp.amount <= 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-canvas px-2 py-0.5 text-[10px] font-bold text-muted ring-1 ring-line">
                            <CircleHelp className="h-2.5 w-2.5" /> Pas encore chiffrée
                          </span>
                        ) : paired ? (
                          <span
                            className="inline-flex items-center gap-1 rounded-lg bg-success/12 px-2 py-0.5 text-[10px] font-bold text-success ring-1 ring-success/30"
                            title={`${paired.description} — ${formatDateFr(paired.date.slice(0, 10))}`}
                          >
                            <Landmark className="h-2.5 w-2.5" /> Sortie du{" "}
                            {formatDateFr(paired.date.slice(0, 10))}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-warning/12 px-2 py-0.5 text-[10px] font-bold text-warning ring-1 ring-warning/30">
                            <TriangleAlert className="h-2.5 w-2.5" /> Manquante
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-end text-sm font-extrabold tabular-nums text-danger">
                        −{formatDA(exp.amount)}
                      </td>
                      <td className="p-3.5 text-end">
                        <div className="flex items-center justify-end gap-2">
                          <span
                            className="h-1.5 w-24 overflow-hidden rounded-full bg-danger/15"
                            aria-hidden="true"
                          >
                            <span
                              className="block h-full rounded-full bg-danger"
                              style={{ width: `${Math.max(share > 0 ? 3 : 0, share)}%` }}
                            />
                          </span>
                          <span className="w-8 text-[10px] tabular-nums text-muted">{share}%</span>
                        </div>
                      </td>
                      <td className="p-3.5 pe-5 text-center">
                        <div className="flex items-center justify-center gap-1 opacity-70 transition-opacity group-hover:opacity-100">
                          {can("edit") && (
                            <button
                              type="button"
                              onClick={() => openEdit(exp)}
                              title="Modifier"
                              aria-label={`Modifier la dépense ${exp.name}`}
                              className="cursor-pointer rounded-lg p-1.5 text-muted transition-colors hover:bg-accent/10 hover:text-accent-ink"
                            >
                              <Edit className="h-4 w-4" />
                            </button>
                          )}
                          {can("delete") && (
                            <button
                              type="button"
                              onClick={() => remove(exp)}
                              title="Supprimer"
                              aria-label={`Supprimer la dépense ${exp.name}`}
                              className="cursor-pointer rounded-lg p-1.5 text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-line bg-canvas/40 text-xs font-bold">
                  <td className="p-3.5 ps-5 text-muted" colSpan={4}>
                    Total de {rows.length} dépense(s) — {periodLabel}
                    {categoryFilter &&
                      ` · ${
                        categoryFilter === "__none" ? "non classées" : categoryName(categoryFilter)
                      }`}
                  </td>
                  <td className="p-3.5 text-end text-sm font-extrabold tabular-nums text-danger">
                    −{formatDA(stats.total)}
                  </td>
                  <td className="p-3.5 text-end text-[10px] text-muted">100%</td>
                  <td className="p-3.5 pe-5" />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
           LA SAISIE — la même boîte pour créer et pour corriger
         ===================================================================== */}
      <Modal
        open={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={editing ? "Modifier la dépense" : "Enregistrer une dépense"}
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">
              Désignation / nom *
            </label>
            <Input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex : facture d'électricité, fourrage, maréchalerie"
              className="rounded-xl"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Catégorie</label>
            <Select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl"
            >
              {/* « Non classée » est un choix explicite, pas un oubli — et la
                  liste de modification ne le proposait pas, si bien qu'on ne
                  pouvait pas retirer une catégorie posée par erreur. */}
              <option value="">Non classée</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <p className="mt-1 text-[10px] text-muted">
              Les catégories se créent, se renomment et se suppriment depuis l&apos;écran, sous les
              chiffres.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">Montant (DA)</label>
              <Input
                type="number"
                min={0}
                value={amount || ""}
                onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))}
                placeholder="Ex : 1 500"
                className="rounded-xl"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">
                Date de la dépense *
              </label>
              <Input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="rounded-xl"
              />
            </div>
          </div>

          {/* CE QUE L'ENREGISTREMENT VA FAIRE À LA CAISSE — dit avant, pas après. */}
          <div
            className={`flex items-start gap-2.5 rounded-xl border p-3 text-[11px] leading-relaxed ${
              amount > 0
                ? "border-danger/30 bg-danger/5 text-ink"
                : "border-line bg-canvas/50 text-muted"
            }`}
          >
            <Landmark
              className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${amount > 0 ? "text-danger" : "text-muted"}`}
            />
            {amount > 0 ? (
              <span>
                La caisse sortira <strong className="text-danger">{formatDA(amount)}</strong> au{" "}
                <strong>{formatDateFr(date)}</strong> — la date de la DÉPENSE, pas celle de la
                saisie.
                {editing && " La sortie existante est ajustée, pas doublée."}
              </span>
            ) : (
              <span>
                Sans montant, la dépense est simplement <strong>notée</strong> : aucune sortie de
                caisse n&apos;est écrite. Elle le sera le jour où vous la chiffrerez.
              </span>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="outline" onClick={() => setIsFormOpen(false)}>
              Annuler
            </Button>
            <Button onClick={submit}>{editing ? "Enregistrer" : "Enregistrer la dépense"}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

/** Une carte de chiffre. Le libellé en casse de phrase, la valeur en chiffres
 *  proportionnels — `tabular-nums` donne à chaque chiffre la largeur d'un 0,
 *  ce qui fait flotter un grand nombre ; les colonnes, elles, les gardent. */
function StatTile({
  label,
  value,
  foot,
  tone,
  icon: Icon,
  index,
}: {
  label: string;
  value: string;
  foot: string;
  tone: "danger" | "warning" | "accent" | "neutral";
  icon: LucideIcon;
  index: number;
}) {
  const TONES = {
    danger: { ink: "text-danger", tile: "bg-danger/10 text-danger ring-danger/20" },
    warning: { ink: "text-warning", tile: "bg-warning/10 text-warning ring-warning/20" },
    accent: { ink: "text-accent-ink", tile: "bg-accent/12 text-accent-ink ring-accent/25" },
    neutral: { ink: "text-ink", tile: "bg-primary-50 text-accent-ink ring-accent/20" },
  } as const;
  const t = TONES[tone];
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.05, 0.3), duration: 0.3 }}
      className="rounded-2xl border border-line bg-surface p-4 card-shadow"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="block text-[11px] font-semibold leading-tight text-muted">{label}</span>
          <strong className={`mt-1.5 block text-xl font-extrabold leading-none ${t.ink}`}>
            {value}
          </strong>
        </div>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 ${t.tile}`}
          aria-hidden="true"
        >
          <Icon className="h-4 w-4" strokeWidth={2} />
        </span>
      </div>
      <span className="mt-2 block truncate text-[10px] text-muted" title={foot}>
        {foot}
      </span>
    </motion.div>
  );
}
