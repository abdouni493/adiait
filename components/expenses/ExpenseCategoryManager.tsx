"use client";

/**
 * =============================================================================
 *  LES CATÉGORIES DE DÉPENSE — SUR L'ÉCRAN, PAS DANS UN FORMULAIRE
 * =============================================================================
 *
 *  Une catégorie ne pouvait QUE naître. Elle se créait depuis la boîte de
 *  saisie d'une dépense — ce qui est juste : on n'a pas à quitter sa saisie
 *  pour aller déclarer « Fourrage » — mais ensuite, plus rien : pas de
 *  renommage, pas de suppression. Une faute de frappe (« Électircité ») restait
 *  en place pour toujours, et une catégorie créée par erreur encombrait toutes
 *  les listes de l'application.
 *
 *  Elle se modifie et se supprime donc ICI, sur l'écran principal, là où on la
 *  voit — et chaque carte dit ce qu'elle porte avant qu'on y touche.
 *
 *  CE QUI PROTÈGE LES ÉCRITURES DÉJÀ PASSÉES : une catégorie encore portée par
 *  des dépenses ne disparaît pas en silence. On demande ce que ses dépenses
 *  deviennent — non classées, ou reversées sur une autre — et on le fait. Sans
 *  cela, le magasin garderait une clé étrangère morte, et la réplication
 *  suivante ferait refuser toute la ligne par la base.
 */

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, FolderOpen, Pencil, Plus, Tag, Trash2, TriangleAlert, X } from "lucide-react";
import { uid, useData } from "@/lib/store/data";
import { useToast } from "@/lib/store/toast";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input, Select } from "@/components/ui/SearchInput";
import { expenseCategoryUsage, expensesByCategory } from "@/lib/cash";
import { formatDA } from "@/lib/utils";
import { formatDateFr } from "@/lib/helpers";

export function ExpenseCategoryManager({
  /** la catégorie dont on lit les dépenses — "" = toutes */
  selected,
  onSelect,
  canEdit,
  canDelete,
  canCreate,
}: {
  selected: string;
  onSelect: (categoryId: string) => void;
  canEdit: boolean;
  canDelete: boolean;
  canCreate: boolean;
}) {
  const { categories, expenses, push, renameExpenseCategory, deleteExpenseCategory } = useData();
  const addToast = useToast((s) => s.addToast);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  /** la catégorie qu'on s'apprête à supprimer, et ce qu'elle porte */
  const [doomed, setDoomed] = useState<{ id: string; name: string; count: number; total: number } | null>(
    null,
  );
  const [moveTo, setMoveTo] = useState("unclassify");

  const usage = useMemo(() => expenseCategoryUsage(expenses), [expenses]);
  const rows = useMemo(() => expensesByCategory(expenses, categories), [expenses, categories]);
  /** Les catégories déclarées, dans l'ordre de leur poids — « Non classée »
   *  n'en est pas une : elle est l'absence de catégorie, et ne se modifie pas. */
  const declared = rows.filter((r) => r.id !== "");
  const unclassified = rows.find((r) => r.id === "");
  const scale = Math.max(...rows.map((r) => r.total), 1);
  const grandTotal = rows.reduce((n, r) => n + r.total, 0);

  const startEdit = (id: string, name: string) => {
    setEditingId(id);
    setDraft(name);
    setAdding(false);
  };

  const commitEdit = async () => {
    if (!editingId) return;
    const res = await renameExpenseCategory(editingId, draft);
    if (!res.ok) {
      addToast({
        type: "danger",
        title: "Renommage refusé",
        message:
          res.reason === "duplicate"
            ? `Une catégorie « ${draft.trim()} » existe déjà : deux catégories du même nom ne se distinguent plus dans un total.`
            : "Donnez-lui un nom.",
      });
      return;
    }
    addToast({
      type: "success",
      title: "Catégorie renommée",
      message: `Les dépenses et leurs sorties de caisse portent désormais « ${draft.trim()} ».`,
    });
    setEditingId(null);
    setDraft("");
  };

  const create = () => {
    const name = newName.trim();
    if (!name) return;
    const clash = categories.find((c) => c.name.trim().toLowerCase() === name.toLowerCase());
    if (clash) {
      // Deux catégories du même nom ne se distinguent plus dans un total : on
      // rattache la lecture à celle qui existe déjà plutôt que d'en créer une.
      onSelect(clash.id);
      setAdding(false);
      setNewName("");
      addToast({
        type: "info",
        title: "Catégorie déjà déclarée",
        message: `« ${clash.name} » existait déjà — c'est elle qui est affichée.`,
      });
      return;
    }
    const id = uid("cat");
    push("categories", { id, name });
    setAdding(false);
    setNewName("");
    addToast({ type: "success", title: "Catégorie créée", message: name });
  };

  const askDelete = (id: string, name: string) => {
    const used = usage.get(id);
    if (!used || used.count === 0) {
      // Rien ne la porte : elle part sans question.
      if (!confirm(`Supprimer la catégorie « ${name} » ? Aucune dépense ne la porte.`)) return;
      void deleteExpenseCategory(id, "unclassify").then(() => {
        if (selected === id) onSelect("");
        addToast({ type: "success", title: "Catégorie supprimée", message: name });
      });
      return;
    }
    setMoveTo("unclassify");
    setDoomed({ id, name, count: used.count, total: used.total });
  };

  const confirmDelete = async () => {
    if (!doomed) return;
    const res = await deleteExpenseCategory(doomed.id, moveTo);
    if (!res.ok) {
      addToast({
        type: "danger",
        title: "Suppression refusée",
        message: "La catégorie n'a pas pu être supprimée.",
      });
      return;
    }
    const target = categories.find((c) => c.id === moveTo);
    addToast({
      type: "success",
      title: "Catégorie supprimée",
      message: target
        ? `${res.moved} dépense(s) reversée(s) sur « ${target.name} ».`
        : `${res.moved} dépense(s) rendue(s) « non classée(s) ».`,
    });
    if (selected === doomed.id) onSelect("");
    setDoomed(null);
  };

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 card-shadow">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-bold text-ink">
          <FolderOpen className="h-3.5 w-3.5 text-accent-ink" />
          Catégories de dépense
          <span className="font-normal text-muted">
            — {declared.length} déclarée(s) ; cliquez pour filtrer, le crayon pour renommer
          </span>
        </h3>
        {canCreate && !adding && (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            <Plus className="h-3.5 w-3.5" /> Nouvelle catégorie
          </Button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {adding && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0, transition: { duration: 0.16 } }}
            className="overflow-hidden"
          >
            <div className="mb-3 flex items-center gap-2 rounded-xl border border-line bg-canvas/60 p-3">
              <Input
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    create();
                  }
                  if (e.key === "Escape") setAdding(false);
                }}
                placeholder="Nom de la catégorie — ex. Fourrage, Maréchalerie, Vétérinaire"
                className="h-9 flex-1 text-xs"
              />
              <button
                type="button"
                onClick={create}
                disabled={!newName.trim()}
                aria-label="Créer la catégorie"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-gradient-accent text-[#241a05] disabled:opacity-40"
              >
                <Check className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdding(false);
                  setNewName("");
                }}
                aria-label="Annuler"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-line text-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {declared.length === 0 && !unclassified ? (
        <p className="rounded-xl border border-dashed border-line py-8 text-center text-xs text-muted">
          Aucune catégorie encore. Déclarez-en une pour ranger les dépenses — « Fourrage », «
          Maréchalerie », « Vétérinaire ».
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {/* « Toutes » — le choix explicite de ne pas filtrer. */}
          <CategoryTile
            label="Toutes les dépenses"
            total={grandTotal}
            count={rows.reduce((n, r) => n + r.count, 0)}
            share={1}
            on={selected === ""}
            onSelect={() => onSelect("")}
          />

          {declared.map((row) => (
            <CategoryTile
              key={row.id}
              label={row.name}
              total={row.total}
              count={row.count}
              lastDate={row.lastDate}
              share={row.total / scale}
              on={selected === row.id}
              onSelect={() => onSelect(row.id)}
              editing={editingId === row.id}
              draft={draft}
              onDraft={setDraft}
              onCommit={commitEdit}
              onCancel={() => {
                setEditingId(null);
                setDraft("");
              }}
              onEdit={canEdit ? () => startEdit(row.id, row.name) : undefined}
              onDelete={canDelete ? () => askDelete(row.id, row.name) : undefined}
            />
          ))}

          {/* « Non classée » n'est pas une catégorie : c'est leur absence. Elle
              se lit, elle ne se renomme pas et ne se supprime pas. */}
          {unclassified && (
            <CategoryTile
              label="Non classée"
              hint="Dépenses sans catégorie"
              total={unclassified.total}
              count={unclassified.count}
              lastDate={unclassified.lastDate}
              share={unclassified.total / scale}
              on={selected === "__none"}
              onSelect={() => onSelect("__none")}
            />
          )}
        </div>
      )}

      {/* ---- CE QUE DEVIENNENT LES DÉPENSES D'UNE CATÉGORIE SUPPRIMÉE ---- */}
      <Modal
        open={doomed !== null}
        onClose={() => setDoomed(null)}
        title="Supprimer la catégorie"
      >
        {doomed && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-warning/35 bg-warning/5 p-3">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <p className="text-xs leading-relaxed text-ink">
                <strong>« {doomed.name} »</strong> porte encore{" "}
                <strong>{doomed.count} dépense(s)</strong> pour{" "}
                <strong className="text-danger">{formatDA(doomed.total)}</strong>. Ces dépenses ne
                sont pas supprimées — seule la catégorie l&apos;est. Dites ce qu&apos;elles
                deviennent.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">
                Ses dépenses deviennent *
              </label>
              <Select
                value={moveTo}
                onChange={(e) => setMoveTo(e.target.value)}
                className="w-full rounded-xl"
              >
                <option value="unclassify">Non classées</option>
                {categories
                  .filter((c) => c.id !== doomed.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      Reversées sur « {c.name} »
                    </option>
                  ))}
              </Select>
              <p className="mt-1 text-[10px] leading-relaxed text-muted">
                Le libellé de leur sortie de caisse suit : il nomme la catégorie, et doit donc
                dire la nouvelle.
              </p>
            </div>

            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Button variant="outline" onClick={() => setDoomed(null)}>
                Annuler
              </Button>
              <Button variant="danger" onClick={confirmDelete}>
                Supprimer la catégorie
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}

/**
 * LA CARTE D'UNE CATÉGORIE.
 *
 * Elle filtre au clic, se renomme sur place, et porte une jauge à l'échelle de
 * la catégorie la plus lourde : le rapport entre les postes de dépense se
 * saisit d'un coup d'œil, sans lire les chiffres — qui sont là quand même.
 */
function CategoryTile({
  label,
  hint,
  total,
  count,
  lastDate,
  share,
  on,
  onSelect,
  onEdit,
  onDelete,
  editing = false,
  draft = "",
  onDraft,
  onCommit,
  onCancel,
}: {
  label: string;
  hint?: string;
  total: number;
  count: number;
  lastDate?: string;
  share: number;
  on: boolean;
  onSelect: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  editing?: boolean;
  draft?: string;
  onDraft?: (v: string) => void;
  onCommit?: () => void;
  onCancel?: () => void;
}) {
  if (editing) {
    return (
      <div className="rounded-xl border border-accent/45 bg-accent/5 p-3">
        <div className="flex items-center gap-2">
          <Input
            autoFocus
            value={draft}
            onChange={(e) => onDraft?.(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onCommit?.();
              }
              if (e.key === "Escape") onCancel?.();
            }}
            className="h-8 flex-1 text-xs"
            aria-label={`Nouveau nom pour la catégorie ${label}`}
          />
          <button
            type="button"
            onClick={onCommit}
            disabled={!draft.trim()}
            aria-label="Enregistrer le nom"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-gradient-accent text-[#241a05] disabled:opacity-40"
          >
            <Check className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Annuler le renommage"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-line text-muted hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <p className="mt-1.5 text-[10px] text-muted">
          Les {count} dépense(s) de cette catégorie, et leurs sorties de caisse, porteront le
          nouveau nom.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`group relative rounded-xl border p-3 transition-colors ${
        on
          ? "border-accent/50 bg-accent/10"
          : "border-line bg-canvas/40 hover:border-accent/35 hover:bg-canvas/70"
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={on}
        className="w-full cursor-pointer text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        <span className="flex items-center gap-1.5 pe-14 text-xs font-bold text-ink">
          <Tag className="h-3 w-3 shrink-0 text-accent-ink" />
          <span className="truncate">{label}</span>
        </span>
        <strong className="mt-1.5 block text-base font-extrabold leading-none text-danger">
          −{formatDA(total)}
        </strong>
        <div
          className="mt-2 h-1 w-full overflow-hidden rounded-full bg-danger/15"
          aria-hidden="true"
        >
          <span
            className="block h-full rounded-full bg-danger transition-[width] duration-500 motion-reduce:transition-none"
            style={{ width: `${Math.max(total > 0 ? 3 : 0, Math.round(share * 100))}%` }}
          />
        </div>
        <span className="mt-1.5 block truncate text-[10px] text-muted">
          {count === 0 ? "Aucune dépense" : `${count} dépense${count > 1 ? "s" : ""}`}
          {lastDate && ` · dernière le ${formatDateFr(lastDate.slice(0, 10))}`}
          {hint && ` · ${hint}`}
        </span>
      </button>

      {(onEdit || onDelete) && (
        <div className="absolute end-2 top-2 flex gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              aria-label={`Renommer la catégorie ${label}`}
              title="Renommer"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-accent/15 hover:text-accent-ink"
            >
              <Pencil className="h-3 w-3" />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              aria-label={`Supprimer la catégorie ${label}`}
              title="Supprimer"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-danger/15 hover:text-danger"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
