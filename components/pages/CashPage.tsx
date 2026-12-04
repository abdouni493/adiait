"use client";

/**
 * =============================================================================
 *  LA CAISSE — CE QUI EST ENTRÉ, CE QUI EST SORTI, ET POURQUOI
 * =============================================================================
 *
 *  L'écran posait ses totaux à la main, un `filter().reduce()` par carte. Quatre
 *  choses en découlaient, et les quatre mentaient :
 *
 *   1. LA SOMME DES CARTES NE VALAIT PAS LE FLUX NET affiché juste au-dessus.
 *      Les dépôts manuels n'avaient aucune carte ; l'écurie et les autres
 *      dettes n'en avaient qu'au conditionnel, donc elles disparaissaient les
 *      jours creux. Rien ne le signalait.
 *   2. LA COLONNE « SOLDE APRÈS » REPARTAIT DE ZÉRO à chaque filtre : elle
 *      cumulait les lignes VISIBLES, ce qui n'est le solde de rien. La même
 *      ligne affichait trois soldes différents selon l'onglet ouvert.
 *   3. « PAIEMENTS CHEVALIERS » ÉTAIT UN NET PRÉSENTÉ COMME UN BRUT : les
 *      dettes avancées par le club y étaient soustraites, puis annoncées en
 *      dessous par un « dont… » qui laissait croire qu'elles étaient dedans.
 *   4. LA BOÎTE DE CORRECTION POUVAIT INVERSER UN SIGNE. Elle ne connaissait ni
 *      l'écurie ni les autres dettes : corriger un achat de cheval le
 *      réécrivait en POSITIF — une sortie de 90 000 DA devenue recette.
 *
 *  Les totaux sont maintenant lus dans `lib/cash` — un seul endroit décide du
 *  signe d'un type et du seau où il se range — et les NEUF SEAUX couvrent les
 *  douze types sans recouvrement. Leur somme vaut donc le flux net par
 *  construction ; l'écran l'affiche, et le dit quand ça ne tombe pas juste.
 *
 *  ET CHAQUE TOTAL S'OUVRE. C'est le reste du travail : un chiffre qu'on ne
 *  peut pas déplier est un chiffre qu'il faut croire. Un clic sur n'importe
 *  quelle carte rend les mouvements qui la composent, leur répartition par
 *  type, par rubrique et par caisse, et le solde réel après chacun.
 */

import { useCallback, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { useData } from "@/lib/store/data";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input, Select } from "@/components/ui/SearchInput";
import { PageHeader } from "@/components/layout/PageHeader";
import { CashCategoryPicker } from "@/components/cash/CashCategoryPicker";
import { CaisseBadge, CashTypeBadge } from "@/components/cash/CashBadges";
import { CashDrillDown } from "@/components/cash/CashDrillDown";
import { CashFlowCard } from "@/components/cash/CashFlowCard";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Calendar,
  ChevronRight,
  Coins,
  Edit,
  HandCoins,
  Landmark,
  Package,
  Receipt,
  Scale,
  Search,
  ShoppingCart,
  Tag,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { CashTransaction, CashTxType, PaymentSource } from "@/lib/types";
import type { CashBucketId, CashPeriod } from "@/lib/cash";
import type { CashCategoryTotal } from "@/lib/helpers";
import {
  MANUAL_CASH_TYPES,
  caisseOf,
  cashBalance,
  cashBuckets,
  cashBucketsReconcile,
  cashSearchText,
  cashTotals,
  cashTypeLabel,
  inRange,
  localDay,
  matchesCashSearch,
  pairExpenseCash,
  paymentIdOfCashRow,
  periodRange,
  phoneSearchForms,
  runningBalances,
  signedCashAmount,
} from "@/lib/cash";
import {
  carteShort,
  cashByCategory,
  chargeRemaining,
  formatDateFr,
  formatDays,
  groupName,
  groupSeanceTotals,
  moduleName,
  monthCodeLabel,
  registrationNumberOf,
  sessionTimeLabel,
  studentName,
  subscriptionTitleOf,
} from "@/lib/helpers";
import { formatDA } from "@/lib/utils";
import { useCan } from "@/lib/usePermissions";

/** L'emblème de chaque seau. Il porte l'identité du total là où la couleur ne
 *  dit que le sens — le vert et le rouge étant, sous deutéranopie, deux gris
 *  voisins (ΔE 4,2 : mesuré, pas supposé). */
const BUCKET_ICON: Record<CashBucketId, LucideIcon> = {
  student_in: UserCheck,
  manual_in: Wallet,
  stable_in: Coins,
  other_debt_in: HandCoins,
  teacher_out: BookOpen,
  expense_out: Receipt,
  manual_out: ArrowDownLeft,
  stable_out: ShoppingCart,
  student_debt: AlertTriangle,
};

const PERIOD_LABEL: Record<CashPeriod, string> = {
  all: "tout l'historique",
  today: "aujourd'hui",
  week: "les 7 derniers jours",
  month: "ce mois-ci",
  year: "cette année",
  custom: "période personnalisée",
};

const PERIOD_CHIPS: Array<{ id: CashPeriod; label: string }> = [
  { id: "all", label: "Tout l'historique" },
  { id: "today", label: "Aujourd'hui" },
  { id: "week", label: "7 derniers jours" },
  { id: "month", label: "Ce mois-ci" },
  { id: "year", label: "Cette année" },
  { id: "custom", label: "Période personnalisée" },
];

type TabId =
  | "all"
  | "students"
  | "teachers"
  | "school_expenses"
  | "manual"
  | "stable"
  | "debts";

/** Ce que chaque onglet du journal retient — dit par les TYPES, pas par une
 *  condition recopiée à trois endroits. */
const TAB_TYPES: Record<Exclude<TabId, "all">, CashTxType[]> = {
  students: ["student_payment", "student_debt"],
  teachers: ["teacher_payment", "acompte"],
  school_expenses: ["expense"],
  manual: ["deposit", "withdraw"],
  stable: ["horse_purchase", "horse_sale", "horse_expense", "horse_owner_payment"],
  debts: ["other_debt_payment"],
};

/** Ce qu'une boîte de détail a besoin de savoir pour s'ouvrir. */
interface Drill {
  title: string;
  hint: string;
  icon: LucideIcon;
  transactions: CashTransaction[];
}

export function CashPage() {
  const can = useCan("cash");
  const db = useData();
  const {
    cash,
    cashCategories,
    cashMove,
    deleteCashTransaction,
    updateItem,
    groupSeances,
    teachers,
    teacherPayments,
    payments,
    students,
    expenses,
  } = db;

  // ---- les filtres ---------------------------------------------------------
  /** La caisse s'ouvre sur TOUT l'historique : la question posée à cet écran
   *  est « qu'est-ce qui est passé par la caisse ? », et un écran vide dès le
   *  lendemain d'un encaissement n'y répond pas. */
  const [period, setPeriod] = useState<CashPeriod>("all");
  const [customStart, setCustomStart] = useState(localDay());
  const [customEnd, setCustomEnd] = useState(localDay());
  const [query, setQuery] = useState("");
  /** Quelle caisse regarde-t-on ? La générale voit TOUT — c'est sa définition. */
  const [scope, setScope] = useState<"all" | "general" | "secondary">("all");
  const [activeTab, setActiveTab] = useState<TabId>("all");

  // ---- les boîtes ----------------------------------------------------------
  const [isDepositOpen, setIsDepositOpen] = useState(false);
  const [isWithdrawOpen, setIsWithdrawOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [drill, setDrill] = useState<Drill | null>(null);

  // ---- la saisie d'un dépôt / d'un retrait ---------------------------------
  const [amount, setAmount] = useState<number>(0);
  const [description, setDescription] = useState("");
  const [txDate, setTxDate] = useState(localDay());
  const [categoryId, setCategoryId] = useState("");

  // ---- la correction d'un mouvement ----------------------------------------
  const [selectedTx, setSelectedTx] = useState<CashTransaction | null>(null);
  const [editAmount, setEditAmount] = useState<number>(0);
  const [editDescription, setEditDescription] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editType, setEditType] = useState<CashTxType>("deposit");
  const [editCategoryId, setEditCategoryId] = useState("");

  const resetForm = () => {
    setAmount(0);
    setDescription("");
    setTxDate(localDay());
    setCategoryId("");
  };

  // ===========================================================================
  //  LES CHIFFRES — tous lus dans `lib/cash`, aucun refait ici
  // ===========================================================================

  /** Les bornes de la période, calculées UNE fois : le journal, les cartes et
   *  les tableaux de détail parlent donc toujours des mêmes jours. */
  const range = useMemo(
    () => periodRange(period, customStart, customEnd),
    [period, customStart, customEnd],
  );

  /** Le périmètre : la caisse qu'on regarde, sur tout son historique. C'est lui
   *  qui porte le SOLDE — un solde ne connaît pas de période. */
  const scoped = useMemo(
    () => (scope === "all" ? cash : cash.filter((t) => caisseOf(t) === scope)),
    [cash, scope],
  );

  /**
   * LE SOLDE RÉEL APRÈS CHAQUE MOUVEMENT.
   *
   * Cumulé sur tout l'historique du périmètre, puis lu par identifiant. C'est
   * ce qui fait qu'une ligne du 3 mars garde le même solde qu'on la regarde
   * dans l'onglet des chevaliers, dans un filtre d'une semaine ou dans tout
   * l'historique.
   */
  const balances = useMemo(
    () => runningBalances(cash, scope === "all" ? "all" : scope),
    [cash, scope],
  );

  const periodTx = useMemo(() => scoped.filter((t) => inRange(t.date, range)), [scoped, range]);

  /**
   * LA PIÈCE DERRIÈRE CHAQUE MOUVEMENT — calculée une fois, pour tous.
   *
   * Une ligne de caisse ne dit qu'un montant. Ce qu'on veut lire, c'est CE
   * QU'ELLE PAIE : quel chevalier, quelle carte, quelle dépense, quel règlement.
   *
   * L'ancienne version refaisait un `find` dans quatre tableaux POUR CHAQUE
   * LIGNE AFFICHÉE, à chaque rendu. Ici les pièces sont indexées d'abord, puis
   * la table des détails est dressée en un seul passage : la recherche peut
   * donc porter sur le détail — ce qu'elle ne pouvait pas faire sans rendre
   * chaque frappe au clavier quadratique.
   */
  const detailMap = useMemo(() => {
    const settlementByCash = new Map(
      teacherPayments.filter((p) => p.cashId).map((p) => [p.cashId as string, p]),
    );
    const teacherById = new Map(teachers.map((t) => [t.id, t]));
    const studentById = new Map(students.map((s) => [s.id, s]));
    const categoryById = new Map(db.categories.map((c) => [c.id, c]));

    /**
     * LES VERSEMENTS, RANGÉS PAR SECONDE ET PAR MONTANT.
     *
     * Le mouvement de caisse et la ligne d'historique du chevalier sont écrits
     * dans la même seconde, du même montant : c'est ce qui les apparie — le
     * même repère que `deleteCashTransaction` emploie.
     *
     * La seconde SEULE ne suffit pas. Une reprise de données, un import, une
     * journée saisie d'un coup posent plusieurs versements sur le même
     * horodatage, et le premier venu se retrouvait alors recopié sur toutes les
     * lignes : trois cents mouvements annonçant le même chevalier, la même
     * carte, le même reste. Le montant tranche, et chaque versement n'est
     * consommé qu'UNE fois.
     */
    /**
     * LE LIEN EXACT D'ABORD. Une ligne écrite depuis ce correctif porte dans
     * son identifiant le versement qu'elle encaisse (`csh-pay-<id>`) : on le
     * lit tel quel, sans deviner. Ces versements-là sont retirés du repère
     * « seconde + montant », réservé aux lignes plus anciennes, pour qu'aucune
     * ancienne ligne ne puisse les revendiquer.
     */
    const paymentById = new Map(payments.map((p) => [p.id, p]));
    const linkedPaymentIds = new Set<string>();
    for (const c of cash) {
      const pid = paymentIdOfCashRow(c.id);
      if (pid) linkedPaymentIds.add(pid);
    }

    const paymentsByKey = new Map<string, Array<(typeof payments)[number]>>();
    for (const pmt of payments) {
      if (linkedPaymentIds.has(pmt.id)) continue;
      const second = Math.floor(new Date(pmt.date).getTime() / 1000);
      const key = `${second}|${Math.abs(Math.round(pmt.amountPaid * 100))}`;
      const list = paymentsByKey.get(key);
      if (list) list.push(pmt);
      else paymentsByKey.set(key, [pmt]);
    }
    const takePayment = (tx: CashTransaction) => {
      const second = Math.floor(new Date(tx.date).getTime() / 1000);
      const cents = Math.abs(Math.round(tx.amount * 100));
      const label = tx.description.toLowerCase();
      for (const s of [second, second - 1, second + 1]) {
        const list = paymentsByKey.get(`${s}|${cents}`);
        if (!list || list.length === 0) continue;
        // Même seconde, même montant : le LIBELLÉ tranche. Il nomme le
        // chevalier (« Solde C4 — Nassim Messaoudi »), ce qui suffit à ne pas
        // intervertir deux versements rigoureusement simultanés.
        const exact = list.findIndex((pmt) => {
          const stu = studentById.get(pmt.studentId);
          return stu ? label.includes(`${stu.firstName} ${stu.lastName}`.toLowerCase()) : false;
        });
        return list.splice(exact >= 0 ? exact : 0, 1)[0];
      }
      return undefined;
    };

    /** Les dépenses et leurs sorties, appariées UNE À UNE — une même sortie ne
     *  peut pas être revendiquée par deux dépenses. */
    const expenseByCash = new Map(
      [...pairExpenseCash(expenses, cash)].map(([expId, row]) => [
        row.id,
        expenses.find((e) => e.id === expId)!,
      ]),
    );

    const out = new Map<string, string>();
    /** ce que la recherche doit AUSSI trouver sans l'afficher : les autres
     *  écritures d'un téléphone, le parent et son numéro */
    const extra = new Map<string, string>();
    const chargeById = new Map(db.studentCharges.map((c) => [c.id, c]));
    const parentById = new Map(db.parents.map((p) => [p.id, p]));

    // L'ordre compte : `takePayment` consomme, donc on apparie du plus ancien
    // au plus récent — le même ordre dans lequel les deux lignes ont été
    // écrites.
    const chrono = cash
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

    for (const tx of chrono) {
      let text = "";

      if (tx.type === "teacher_payment") {
        const pay = settlementByCash.get(tx.id);
        if (pay) {
          const t = teacherById.get(pay.teacherId);
          const name = t ? `${t.firstName} ${t.lastName}` : "Entraîneur";
          const b = pay.board;
          // Un règlement de CARTE porte sa photographie : on peut donc dire
          // exactement ce qu'il a payé, au lieu de « 3 créneaux ».
          text = b
            ? [
                name,
                `${b.emploi} · ${b.groupName} · ${carteShort(b.monthCode)}`,
                `${b.students.length} chevalier(s) · ${b.held}/${b.size} séances`,
                `brut ${formatDA(b.gross)}`,
                b.arrears.length > 0 ? `${b.arrears.length} arriéré(s) rattrapé(s)` : "",
                b.deductionsTotal > 0 ? `${formatDA(b.deductionsTotal)} de retenues` : "",
              ]
                .filter(Boolean)
                .join(" · ")
            : [
                name,
                (pay.months ?? []).map((m) => `${m.title} ${m.monthCode}`).join(" · ") ||
                  `${pay.sessionsCount} créneau(x)`,
                pay.gross != null ? `brut ${formatDA(pay.gross)}` : "",
                (pay.arrears ?? []).length > 0
                  ? `${(pay.arrears ?? []).length} arriéré(s) débloqué(s)`
                  : "",
              ]
                .filter(Boolean)
                .join(" · ");
        }
      } else if (tx.type === "student_payment" || tx.type === "student_debt") {
        const linkedId = paymentIdOfCashRow(tx.id);
        const near = linkedId ? paymentById.get(linkedId) : takePayment(tx);
        if (near) {
          const stu = studentById.get(near.studentId);
          const charge = near.chargeId ? chargeById.get(near.chargeId) : undefined;
          // CE QUE LE VERSEMENT PAIE : un frais (l'engagement, une tenue…) avec
          // son créneau, ou la cotisation d'un emploi du temps et sa carte.
          const subId = charge?.subscriptionId ?? near.subscriptionId;
          const what = charge
            ? `${charge.name}${subId ? ` — ${subscriptionTitleOf(db, subId)}` : ""}`
            : near.type === "debt_payment"
              ? "Règlement de dette"
              : subId
                ? subscriptionTitleOf(db, subId)
                : "";
          const left = charge
            ? chargeRemaining(charge) > 0
              ? `reste ${formatDA(chargeRemaining(charge))} sur ${charge.name.toLowerCase()}`
              : `${charge.name.toLowerCase()} soldé`
            : near.rest > 0
              ? `reste ${formatDA(near.rest)}`
              : "soldé";
          text = [
            stu ? `${stu.firstName} ${stu.lastName}`.trim() : "Chevalier",
            stu ? `N° ${registrationNumberOf(db, stu)}` : "",
            stu?.phone ? `☎ ${stu.phone}` : "",
            what,
            near.monthCode && !charge ? monthCodeLabel(near.monthCode) : "",
            left,
          ]
            .filter(Boolean)
            .join(" · ");

          if (stu) {
            const parent = stu.parentId ? parentById.get(stu.parentId) : undefined;
            extra.set(
              tx.id,
              [
                ...phoneSearchForms(stu.phone),
                ...phoneSearchForms(stu.phone2),
                parent ? `${parent.firstName} ${parent.lastName}` : "",
                ...phoneSearchForms(parent?.phone),
                near.description ?? "",
              ]
                .filter(Boolean)
                .join(" "),
            );
          }
        }
      } else if (tx.type === "expense") {
        const exp = expenseByCash.get(tx.id);
        if (exp) {
          text = [
            `Dépense « ${exp.name} »`,
            exp.categoryId ? categoryById.get(exp.categoryId)?.name : undefined,
            `du ${formatDateFr(exp.date.slice(0, 10))}`,
          ]
            .filter(Boolean)
            .join(" · ");
        }
      }

      if (text) out.set(tx.id, text);
    }

    return { out, extra };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    cash,
    teacherPayments,
    teachers,
    payments,
    students,
    expenses,
    db.categories,
    db.studentCharges,
    db.parents,
  ]);

  const detailOf = useCallback(
    (tx: CashTransaction) => detailMap.out.get(tx.id) ?? "",
    [detailMap],
  );
  /** le détail affiché, plus ce que la recherche doit trouver sans l'afficher */
  const searchDetailOf = useCallback(
    (tx: CashTransaction) =>
      `${detailMap.out.get(tx.id) ?? ""} ${detailMap.extra.get(tx.id) ?? ""}`,
    [detailMap],
  );

  /** Les mouvements de la période qui répondent à la recherche. Les cartes les
   *  comptent eux aussi : un total qui ne correspond pas à ce qu'on voit sous
   *  les yeux est un total qu'on ne peut pas vérifier. */
  const shownTx = useMemo(() => {
    if (!query.trim()) return periodTx;
    // Chaque mot tapé, dans n'importe quel ordre, en arabe comme en français,
    // téléphone compris — voir `matchesCashSearch`.
    return periodTx.filter((t) =>
      matchesCashSearch(cashSearchText(t, cashCategories, searchDetailOf(t)), query),
    );
  }, [periodTx, query, cashCategories, searchDetailOf]);

  const periodTotals = useMemo(() => cashTotals(shownTx), [shownTx]);
  const buckets = useMemo(() => cashBuckets(shownTx), [shownTx]);
  const reconcile = useMemo(() => cashBucketsReconcile(shownTx), [shownTx]);

  const inBuckets = buckets.filter((b) => b.flow === "in");
  const outBuckets = buckets.filter((b) => b.flow === "out");
  const inScale = Math.max(...inBuckets.map((b) => b.amount), 1);
  const outScale = Math.max(...outBuckets.map((b) => b.amount), 1);

  /** Le solde et les totaux de TOUT l'historique du périmètre : ils ne
   *  dépendent ni de la période ni de la recherche — un solde n'a pas de
   *  période — mais ils SUIVENT la caisse qu'on regarde, ce que l'ancien écran
   *  ne faisait pas (il annonçait les deux caisses même filtré sur une seule). */
  const allTime = useMemo(() => cashTotals(scoped), [scoped]);
  const balance = useMemo(
    () => cashBalance(cash, scope === "all" ? "all" : scope),
    [cash, scope],
  );

  /** Les dépôts et retraits manuels de la période, rangés par rubrique. Seuls
   *  eux en portent une : tout le reste est déjà classé par son `type`, et le
   *  mêler aux rubriques ferait deux classements concurrents pour la même
   *  somme. */
  const categoryRows = useMemo(
    () =>
      cashByCategory(
        shownTx.filter((t) => t.type === "deposit" || t.type === "withdraw"),
        cashCategories,
      ),
    [shownTx, cashCategories],
  );

  const tabTx = useMemo(
    () =>
      activeTab === "all"
        ? shownTx
        : shownTx.filter((t) => TAB_TYPES[activeTab].includes(t.type)),
    [shownTx, activeTab],
  );

  /** Le journal, du plus récent au plus ancien. L'ordre d'affichage ne touche
   *  pas au solde : celui-ci vient du cumul réel, pas de la liste. */
  const journalRows = useMemo(
    () => tabTx.slice().sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [tabTx],
  );

  const periodLabel =
    period === "custom"
      ? `${formatDateFr(range.from)} → ${formatDateFr(range.to)}`
      : PERIOD_LABEL[period];

  // ===========================================================================
  //  LES GESTES
  // ===========================================================================

  const openDrill = (title: string, hint: string, icon: LucideIcon, transactions: CashTransaction[]) =>
    setDrill({ title, hint, icon, transactions });

  const handleDepositSubmit = () => {
    if (amount <= 0 || !description.trim()) {
      alert("Veuillez saisir un montant et une description valides.");
      return;
    }
    cashMove("deposit", amount, description.trim(), txDate, categoryId || undefined);
    setIsDepositOpen(false);
    resetForm();
  };

  const handleWithdrawSubmit = () => {
    if (amount <= 0 || !description.trim()) {
      alert("Veuillez saisir un montant et une description valides.");
      return;
    }
    cashMove("withdraw", amount, description.trim(), txDate, categoryId || undefined);
    setIsWithdrawOpen(false);
    resetForm();
  };

  const openEdit = (tx: CashTransaction) => {
    setSelectedTx(tx);
    setEditAmount(Math.abs(tx.amount));
    setEditDescription(tx.description);
    setEditDate(tx.date.slice(0, 10));
    setEditType(tx.type);
    setEditCategoryId(tx.categoryId ?? "");
    setIsEditOpen(true);
  };

  /**
   * LA CORRECTION D'UN MOUVEMENT.
   *
   * Le signe n'est plus déduit d'une liste écrite à la main — elle oubliait
   * l'écurie et les autres dettes, et réécrivait un achat de cheval en POSITIF.
   * Il vient de `signedCashAmount`, qui le tient du type lui-même.
   *
   * Et le TYPE d'un mouvement qui reflète une pièce tenue ailleurs (un
   * versement de chevalier, une paie, une vente de cheval) ne se change pas :
   * on peut corriger son libellé, sa date, son montant, jamais sa nature — ce
   * serait rompre le lien avec la pièce qui l'a produit.
   */
  const handleSaveEdit = () => {
    if (!selectedTx || editAmount <= 0 || !editDescription.trim() || !editDate) {
      alert("Veuillez remplir tous les champs obligatoires.");
      return;
    }
    const manual = MANUAL_CASH_TYPES.includes(selectedTx.type);
    const type = manual ? editType : selectedTx.type;

    // L'HEURE est conservée : corriger une faute de frappe ne doit pas déplacer
    // la ligne à l'heure de la correction — elle changerait de place dans le
    // journal, donc de solde cumulé.
    const isoDate =
      editDate === selectedTx.date.slice(0, 10)
        ? selectedTx.date
        : `${editDate}T${selectedTx.date.slice(11) || "12:00:00.000Z"}`;

    const patch: Partial<CashTransaction> = {
      type,
      amount: signedCashAmount(type, editAmount),
      description: editDescription.trim(),
      date: isoDate,
    };
    // Seuls les mouvements manuels portent une rubrique ; la colonne est une
    // clé étrangère, donc « aucune » s'écrit absente, jamais "".
    if (manual) patch.categoryId = editCategoryId || undefined;

    updateItem("cash", selectedTx.id, patch);
    setIsEditOpen(false);
    setSelectedTx(null);
  };

  const handleDelete = async (id: string) => {
    const tx = cash.find((c) => c.id === id);
    const message =
      tx?.type === "student_payment"
        ? "Supprimer ce paiement ? Il sera retiré de la caisse ET du compte du chevalier (le solde de son emploi du temps sera repris d'autant). Cette action est irréversible."
        : tx?.type === "expense"
          ? "Supprimer cette dépense ? Elle sera retirée de la caisse ET du registre des dépenses. Cette action est irréversible."
          : "Voulez-vous vraiment supprimer cette transaction ? Cette action est irréversible.";
    if (!confirm(message)) return;
    const res = await deleteCashTransaction(id);
    if (!res.ok) {
      alert(
        "La transaction n'a pas pu être supprimée. Un règlement de dette se corrige en ré-encaissant depuis la fiche du chevalier, pas en l'effaçant.",
      );
    }
  };

  const teacherNameOf = (id: string) => {
    const t = teachers.find((x) => x.id === id);
    return t ? `${t.firstName} ${t.lastName}` : "—";
  };

  /** Les séances libres de GROUPE de la période — le détail complet derrière
   *  leurs deux mouvements de caisse. */
  const periodGroupSeances = useMemo(
    () =>
      groupSeances
        .filter((g) => g.date >= range.from && g.date <= range.to)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [groupSeances, range],
  );

  /** Les règlements d'entraîneurs de la période, dépliés. */
  const periodSettlements = useMemo(
    () =>
      teacherPayments
        .filter((p) => p.paidAt.slice(0, 10) >= range.from && p.paidAt.slice(0, 10) <= range.to)
        .sort((a, b) => b.paidAt.localeCompare(a.paidAt)),
    [teacherPayments, range],
  );

  // ===========================================================================
  //  L'ÉCRAN
  // ===========================================================================

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Landmark}
        title="Caisse"
        subtitle="Tout ce qui est entré et sorti — chaque total s'ouvre sur ses mouvements"
        actions={
          <div className="flex items-center gap-2">
            {can("deposit") && (
              <Button
                variant="success"
                onClick={() => {
                  resetForm();
                  setIsDepositOpen(true);
                }}
              >
                <ArrowUpRight className="h-4 w-4" /> Dépôt
              </Button>
            )}
            {can("withdraw") && (
              <Button
                variant="danger"
                onClick={() => {
                  resetForm();
                  setIsWithdrawOpen(true);
                }}
              >
                <ArrowDownLeft className="h-4 w-4" /> Retrait
              </Button>
            )}
          </div>
        }
      />

      {/* =====================================================================
           LE SOLDE — le chiffre de tête, et les deux totaux qui le composent.
           Il ne dépend NI de la période NI de la recherche : un solde n'a pas
           de période. Il suit en revanche la caisse qu'on regarde, ce que
           l'ancien écran ne faisait pas.
         ===================================================================== */}
      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr_1fr]">
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32 }}
          onClick={() =>
            openDrill(
              "Solde de la caisse",
              `Tous les mouvements de ${scopeLabel(scope)}, depuis l'origine : c'est leur somme qui fait le solde.`,
              Scale,
              scoped,
            )
          }
          className="group relative cursor-pointer overflow-hidden rounded-2xl bg-gradient-primary p-5 text-start text-white card-shadow transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
        >
          <Landmark
            className="pointer-events-none absolute -end-5 -top-4 h-32 w-32 opacity-[0.13]"
            strokeWidth={1.1}
            aria-hidden="true"
          />
          <span className="relative block text-xs font-semibold text-white/80">
            Solde de {scopeLabel(scope)}
          </span>
          {/* LE CHIFFRE DE TÊTE : des chiffres proportionnels, pas tabulaires —
              `tabular-nums` donne à chaque chiffre la largeur d'un 0, ce qui
              fait flotter un grand nombre. Les colonnes, elles, les gardent. */}
          <strong className="relative mt-2 block text-3xl font-black leading-none md:text-4xl">
            {formatDA(balance)}
          </strong>
          <span className="relative mt-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-white/75">
            {/* Le texte est dans SON propre élément : dans une boîte flex, une
                suite de nœuds de texte séparée par un élément perd l'espace qui
                les joignait, et « 541 mouvement(s) » devenait « 541mouvement(s) ». */}
            <span>{allTime.count} mouvement(s) depuis l&apos;origine</span>
            <ChevronRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
          </span>
        </motion.button>

        <HeroSide
          label="Total des recettes"
          hint="Tout ce qui est entré depuis l'origine"
          value={allTime.inflow}
          flow="in"
          icon={ArrowUpRight}
          onClick={() =>
            openDrill(
              "Total des recettes",
              `Toutes les entrées de ${scopeLabel(scope)}, depuis l'origine.`,
              ArrowUpRight,
              scoped.filter((t) => t.amount > 0),
            )
          }
        />
        <HeroSide
          label="Total des dépenses"
          hint="Tout ce qui est sorti depuis l'origine"
          value={allTime.outflow}
          flow="out"
          icon={ArrowDownLeft}
          onClick={() =>
            openDrill(
              "Total des dépenses",
              `Toutes les sorties de ${scopeLabel(scope)}, depuis l'origine.`,
              ArrowDownLeft,
              scoped.filter((t) => t.amount < 0),
            )
          }
        />
      </div>

      {/* =====================================================================
           LA BARRE DE FILTRES — période, caisse, recherche.
         ===================================================================== */}
      <div className="rounded-2xl border border-line bg-surface p-3.5 card-shadow">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {PERIOD_CHIPS.map((chip) => (
              <Chip
                key={chip.id}
                on={period === chip.id}
                onClick={() => setPeriod(chip.id)}
                label={chip.label}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["all", "Les deux caisses"],
                ["general", "Générale"],
                ["secondary", "Secondaire"],
              ] as const
            ).map(([id, label]) => (
              <Chip key={id} on={scope === id} onClick={() => setScope(id)} label={label} />
            ))}
          </div>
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
            <span className="pb-2 text-[10px] text-muted">
              Des bornes saisies à l&apos;envers sont remises dans l&apos;ordre.
            </span>
          </motion.div>
        )}

        <div className="relative mt-3">
          <span className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3 text-muted">
            <Search className="h-4 w-4" />
          </span>
          <Input
            type="text"
            placeholder="Chercher — libellé, type (« chevalier », « écurie »), rubrique, pièce, montant, date…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-10 w-full rounded-xl ps-9 pe-9 text-xs"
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
      </div>

      {/* =====================================================================
           LES TROIS TOTAUX DE LA PÉRIODE, ET LA VÉRIFICATION.
         ===================================================================== */}
      <div className="rounded-2xl border border-line bg-surface p-4 card-shadow">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-ink">
            <Calendar className="h-3.5 w-3.5 text-accent-ink" />
            Les flux de la période
            <span className="font-normal text-muted">— {periodLabel}</span>
          </h3>
          <span className="text-[10px] font-semibold text-muted">
            {periodTotals.count} mouvement(s)
            {query.trim() && " correspondant à la recherche"}
          </span>
        </div>

        <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
          <PeriodTotal
            label="Entrées"
            value={periodTotals.inflow}
            flow="in"
            icon={ArrowUpRight}
            onClick={() =>
              openDrill(
                "Entrées de la période",
                `Tout ce qui est entré en caisse sur ${periodLabel}.`,
                ArrowUpRight,
                shownTx.filter((t) => t.amount > 0),
              )
            }
          />
          <PeriodTotal
            label="Sorties"
            value={periodTotals.outflow}
            flow="out"
            icon={ArrowDownLeft}
            onClick={() =>
              openDrill(
                "Sorties de la période",
                `Tout ce qui est sorti de la caisse sur ${periodLabel}.`,
                ArrowDownLeft,
                shownTx.filter((t) => t.amount < 0),
              )
            }
          />
          <PeriodTotal
            label="Flux net"
            value={periodTotals.net}
            flow={periodTotals.net >= 0 ? "in" : "out"}
            signed
            icon={Scale}
            onClick={() =>
              openDrill(
                "Flux net de la période",
                `Les ${periodTotals.count} mouvement(s) de ${periodLabel}, entrées et sorties confondues : leur somme est le flux net.`,
                Scale,
                shownTx,
              )
            }
          />
        </div>

        {/* LA VÉRIFICATION. Les neuf cartes ci-dessous doivent, additionnées,
            redonner le flux net. Elles le font par construction — mais le dire
            vaut mieux que le supposer, et un type qui échapperait aux seaux se
            verrait ici au lieu de disparaître en silence. */}
        {reconcile.ok ? (
          <p className="mt-3 flex items-center gap-1.5 border-t border-line pt-2.5 text-[10px] text-muted">
            <Scale className="h-3 w-3 shrink-0 text-success" />
            Les neuf totaux ci-dessous couvrent ces {periodTotals.count} mouvement(s) sans
            recouvrement : leur somme redonne exactement le flux net.
          </p>
        ) : (
          <p className="mt-3 flex items-start gap-1.5 rounded-xl border border-danger/30 bg-danger/5 p-2.5 text-[10px] font-semibold text-danger">
            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
            <span>
              Écart de {formatDA(reconcile.gap)} entre le flux net et la somme des totaux
              détaillés
              {reconcile.unknown.length > 0 &&
                ` — ${reconcile.unknown.length} mouvement(s) d'un type que cet écran ne sait pas ranger`}
              . Signalez-le : un total de caisse ne doit jamais rester inexpliqué.
            </span>
          </p>
        )}
      </div>

      {/* =====================================================================
           LES NEUF TOTAUX — deux blocs titrés, chacun d'une seule teinte.
           Le sens ne repose jamais sur la seule couleur : il est dit par le
           titre du bloc, par le signe du montant et par l'emblème de la carte.
         ===================================================================== */}
      <div className="space-y-4">
        <BucketBlock
          title="Ce qui est entré"
          subtitle="Chaque carte s'ouvre sur les mouvements qui la composent"
          icon={ArrowUpRight}
          flow="in"
          total={periodTotals.inflow}
        >
          {inBuckets.map((b, i) => (
            <CashFlowCard
              key={b.id}
              icon={BUCKET_ICON[b.id]}
              label={b.label}
              hint={b.hint}
              amount={b.amount}
              count={b.totals.count}
              flow="in"
              share={b.amount / inScale}
              weight={periodTotals.inflow > 0 ? Math.round((b.amount / periodTotals.inflow) * 100) : 0}
              index={i}
              onClick={() => openDrill(b.label, `${b.hint}, sur ${periodLabel}.`, BUCKET_ICON[b.id], b.transactions)}
            />
          ))}
        </BucketBlock>

        <BucketBlock
          title="Ce qui est sorti"
          subtitle="Chaque carte s'ouvre sur les mouvements qui la composent"
          icon={ArrowDownLeft}
          flow="out"
          total={periodTotals.outflow}
        >
          {outBuckets.map((b, i) => (
            <CashFlowCard
              key={b.id}
              icon={BUCKET_ICON[b.id]}
              label={b.label}
              hint={b.hint}
              amount={b.amount}
              count={b.totals.count}
              flow="out"
              share={b.amount / outScale}
              weight={periodTotals.outflow > 0 ? Math.round((b.amount / periodTotals.outflow) * 100) : 0}
              index={i}
              onClick={() => openDrill(b.label, `${b.hint}, sur ${periodLabel}.`, BUCKET_ICON[b.id], b.transactions)}
            />
          ))}
        </BucketBlock>
      </div>

      {/* Les rubriques des dépôts et retraits manuels — cliquables elles aussi. */}
      <CashCategoryBreakdown
        rows={categoryRows}
        onOpen={(row) =>
          openDrill(
            `Rubrique « ${row.name} »`,
            `Les dépôts et retraits manuels classés sous « ${row.name} », sur ${periodLabel}.`,
            Tag,
            shownTx.filter(
              (t) =>
                (t.type === "deposit" || t.type === "withdraw") &&
                (row.id ? t.categoryId === row.id : !t.categoryId || !cashCategories.some((c) => c.id === t.categoryId)),
            ),
          )
        }
      />

      {/* =====================================================================
           LE JOURNAL
         ===================================================================== */}
      <div className="overflow-hidden rounded-2xl border border-line bg-surface card-shadow">
        <div className="scrollbar-none flex gap-1 overflow-x-auto border-b border-line bg-canvas/40 px-3 pt-3">
          {(
            [
              { id: "all", label: "Tous les mouvements" },
              { id: "students", label: "Chevaliers" },
              { id: "teachers", label: "Entraîneurs & staff" },
              { id: "school_expenses", label: "Dépenses du club" },
              { id: "manual", label: "Dépôts & retraits" },
              { id: "stable", label: "Écurie" },
              { id: "debts", label: "Autres dettes" },
            ] as Array<{ id: TabId; label: string }>
          ).map((tab) => {
            const count =
              tab.id === "all"
                ? shownTx.length
                : shownTx.filter((t) => TAB_TYPES[tab.id as Exclude<TabId, "all">].includes(t.type))
                    .length;
            const on = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={on ? "true" : undefined}
                className={`-mb-px flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-t-xl border-b-2 px-3.5 py-2.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
                  on
                    ? "border-accent bg-surface text-ink"
                    : "border-transparent text-muted hover:bg-canvas/60 hover:text-ink"
                }`}
              >
                {tab.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                    on ? "bg-accent/15 text-accent-ink" : "bg-canvas text-muted"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Le détail des versements de chevaliers — qui, quel emploi, quelle carte. */}
        {(activeTab === "all" || activeTab === "students") && (
          <StudentPaymentsHistory from={range.from} to={range.to} query={query} />
        )}

        {/* Règlements d'entraîneurs — ce que chaque versement a réellement payé */}
        {(activeTab === "all" || activeTab === "teachers") && periodSettlements.length > 0 && (
          <div className="border-b border-line p-4">
            <h4 className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
              <UserCheck className="h-3.5 w-3.5 text-warning" /> Règlements d&apos;entraîneurs (
              {periodSettlements.length})
            </h4>
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full min-w-[900px] text-start text-[11px]">
                <thead className="bg-canvas/50">
                  <tr className="text-[9px] font-bold uppercase tracking-wider text-muted">
                    <th className="p-2.5">Date</th>
                    <th className="p-2.5">Entraîneur</th>
                    <th className="p-2.5">Emploi du temps · carte</th>
                    <th className="p-2.5 text-center">Chevaliers</th>
                    <th className="p-2.5 text-end">Table 1 — chevaliers</th>
                    <th className="p-2.5 text-end">Table 2 — arriérés</th>
                    <th className="p-2.5 text-end">Table 3 — retenues</th>
                    <th className="p-2.5 text-end">Net versé</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {periodSettlements.map((pay) => {
                    const b = pay.board;
                    return (
                      <tr key={pay.id} className="hover:bg-canvas/40">
                        <td className="p-2.5 font-mono text-[10px]">
                          {formatDateFr(pay.paidAt.slice(0, 10))}
                        </td>
                        <td className="p-2.5">
                          <strong className="text-ink">{teacherNameOf(pay.teacherId)}</strong>
                        </td>
                        <td className="p-2.5 text-muted">
                          {b ? (
                            <>
                              <strong className="block text-ink">
                                {b.emploi} · {b.groupName}
                              </strong>
                              <span className="block text-[9px]">
                                {carteShort(b.monthCode)} · {b.held}/{b.size} séances
                              </span>
                            </>
                          ) : (
                            (pay.months ?? []).map((m) => `${m.title} ${m.monthCode}`).join(" · ") ||
                            `${pay.sessionsCount} créneau(x)`
                          )}
                        </td>
                        <td className="p-2.5 text-center font-mono tabular-nums">
                          {b ? b.students.length : pay.studentsCount}
                        </td>
                        <td className="p-2.5 text-end font-mono tabular-nums text-success">
                          {b ? formatDA(b.studentsTotal) : formatDA(pay.gross ?? pay.amount)}
                        </td>
                        <td className="p-2.5 text-end font-mono tabular-nums text-accent-ink">
                          {b
                            ? formatDA(b.arrearsTotal)
                            : formatDA((pay.arrears ?? []).reduce((t, a) => t + a.amount, 0))}
                        </td>
                        <td className="p-2.5 text-end font-mono tabular-nums text-danger">
                          −{" "}
                          {b
                            ? formatDA(b.deductionsTotal)
                            : formatDA(
                                (pay.expenses ?? []).reduce((t, x) => t + x.amount, 0) +
                                  (pay.acomptes ?? []).reduce((t, x) => t + x.amount, 0) +
                                  (pay.childDebts ?? []).reduce((t, x) => t + x.amount, 0) +
                                  (pay.childCharges ?? []).reduce((t, x) => t + x.amount, 0),
                              )}
                        </td>
                        <td className="p-2.5 text-end font-mono font-bold tabular-nums text-warning">
                          {formatDA(pay.amount)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-muted">
              Un règlement se lit en trois tables : les <strong>chevaliers de la carte</strong>, les{" "}
              <strong>arriérés rattrapés</strong> (des parts d&apos;une carte déjà réglée, libérées
              par un paiement tardif) et les <strong>retenues</strong> (dépenses, acomptes,
              cotisation des enfants). Le net versé est la somme des deux premières moins la
              troisième.
            </p>
          </div>
        )}

        {/* Sorties libres de groupe — le détail derrière les deux mouvements */}
        {(activeTab === "all" || activeTab === "teachers") && periodGroupSeances.length > 0 && (
          <div className="border-b border-line p-4">
            <h4 className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
              <UserCheck className="h-3.5 w-3.5 text-accent-ink" /> Sorties libres de groupe (
              {periodGroupSeances.length})
            </h4>
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full min-w-[760px] text-start text-[11px]">
                <thead className="bg-canvas/50">
                  <tr className="text-[9px] font-bold uppercase tracking-wider text-muted">
                    <th className="p-2.5">Date</th>
                    <th className="p-2.5">Séance</th>
                    <th className="p-2.5">Entraîneur</th>
                    <th className="p-2.5 text-center">Chevaliers</th>
                    <th className="p-2.5 text-end">Prix / chevalier</th>
                    <th className="p-2.5 text-end">Encaissé</th>
                    <th className="p-2.5 text-end">Club</th>
                    <th className="p-2.5 text-end">Entraîneur</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {periodGroupSeances.map((g) => {
                    const t = groupSeanceTotals(g);
                    return (
                      <tr key={g.id} className="hover:bg-canvas/40">
                        <td className="p-2.5">
                          <span className="block font-semibold text-ink">{formatDateFr(g.date)}</span>
                          <span className="block font-mono text-[9px] text-muted">
                            {g.startTime} → {g.endTime}
                          </span>
                        </td>
                        <td className="p-2.5">
                          <strong className="block text-ink">{g.title}</strong>
                          {g.description && (
                            <span className="block text-[9px] text-muted">{g.description}</span>
                          )}
                        </td>
                        <td className="p-2.5 text-muted">{teacherNameOf(g.teacherId)}</td>
                        <td className="p-2.5 text-center font-mono tabular-nums">{t.students}</td>
                        <td className="p-2.5 text-end font-mono tabular-nums">
                          {formatDA(t.pricePerStudent)}
                        </td>
                        <td className="p-2.5 text-end font-mono font-bold tabular-nums text-success">
                          {formatDA(t.total)}
                        </td>
                        <td className="p-2.5 text-end font-mono tabular-nums text-accent-ink">
                          {formatDA(t.schoolTotal)}
                        </td>
                        <td className="p-2.5 text-end font-mono tabular-nums text-warning">
                          {formatDA(t.teacherTotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ---- LE JOURNAL LUI-MÊME ---- */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] border-collapse text-start text-xs">
            <thead>
              <tr className="border-b border-line bg-canvas/50 text-[10px] font-bold uppercase tracking-wider text-muted">
                <th className="p-3.5 ps-5">Date / heure</th>
                <th className="p-3.5">Type</th>
                <th className="p-3.5">Caisse</th>
                <th className="p-3.5">Description</th>
                <th className="p-3.5">Détail de la pièce</th>
                <th className="p-3.5 text-end">Montant</th>
                <th
                  className="p-3.5 text-end"
                  title="Le solde réel de la caisse après ce mouvement, cumulé sur tout l'historique. Il ne change donc pas selon l'onglet ou le filtre ouvert."
                >
                  Solde après
                </th>
                <th className="w-24 p-3.5 pe-5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {journalRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="bg-surface/30 p-12 text-center italic text-muted">
                    <div className="mx-auto flex max-w-sm flex-col items-center gap-2">
                      <AlertTriangle className="h-8 w-8 text-muted/60" />
                      <span className="mt-1.5 block font-bold">Aucun mouvement trouvé</span>
                      <span className="block text-[11px] text-muted/80">
                        Aucun mouvement ne correspond à ces critères sur {periodLabel}.
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                journalRows.map((tx) => {
                  const detail = detailOf(tx);
                  const cat = tx.categoryId
                    ? cashCategories.find((c) => c.id === tx.categoryId)?.name
                    : undefined;
                  const after = balances.get(tx.id);
                  return (
                    <tr key={tx.id} className="group transition-colors hover:bg-canvas/50">
                      <td className="p-3.5 ps-5 font-mono text-[10px] text-muted">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 shrink-0 text-muted/70" />
                          <div>
                            <span className="block font-semibold text-ink">
                              {formatDateFr(tx.date.slice(0, 10))}
                            </span>
                            <span className="block">{tx.date.slice(11, 16) || "—"}</span>
                          </div>
                        </div>
                      </td>
                      <td className="p-3.5">
                        <CashTypeBadge type={tx.type} />
                      </td>
                      <td className="p-3.5">
                        <CaisseBadge tx={tx} />
                      </td>
                      <td className="max-w-xs p-3.5 font-semibold text-ink">
                        {tx.description || "—"}
                        {cat && (
                          <span className="mt-0.5 flex items-center gap-1 text-[10px] font-bold text-accent-ink">
                            <Tag className="h-2.5 w-2.5" /> {cat}
                          </span>
                        )}
                      </td>
                      <td className="max-w-xs p-3.5 text-[10px] leading-snug text-muted">
                        {detail || <span className="italic text-muted/60">—</span>}
                      </td>
                      <td
                        className={`p-3.5 text-end text-sm font-extrabold tabular-nums ${
                          tx.amount >= 0 ? "text-success" : "text-danger"
                        }`}
                      >
                        {tx.amount >= 0 ? "+" : "−"}
                        {formatDA(Math.abs(tx.amount))}
                      </td>
                      <td className="p-3.5 text-end font-mono text-[11px] tabular-nums text-muted">
                        {after == null ? "—" : formatDA(after)}
                      </td>
                      <td className="p-3.5 pe-5 text-center">
                        <div className="flex items-center justify-center gap-1 opacity-70 transition-opacity group-hover:opacity-100">
                          {can("edit") && (
                            <button
                              type="button"
                              onClick={() => openEdit(tx)}
                              className="cursor-pointer rounded-lg p-1.5 text-muted transition-colors hover:bg-accent/10 hover:text-accent-ink"
                              title="Modifier"
                              aria-label={`Modifier le mouvement : ${tx.description}`}
                            >
                              <Edit className="h-4 w-4" />
                            </button>
                          )}
                          {can("delete") && (
                            <button
                              type="button"
                              onClick={() => handleDelete(tx.id)}
                              className="cursor-pointer rounded-lg p-1.5 text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                              title="Supprimer"
                              aria-label={`Supprimer le mouvement : ${tx.description}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {journalRows.length > 0 && (
          <div className="flex flex-wrap items-center justify-end gap-4 border-t border-line bg-canvas/30 px-5 py-3 text-[11px]">
            <span className="text-muted">
              {journalRows.length} ligne(s) ·{" "}
              <strong className="text-success tabular-nums">
                +{formatDA(cashTotals(journalRows).inflow)}
              </strong>{" "}
              /{" "}
              <strong className="text-danger tabular-nums">
                −{formatDA(cashTotals(journalRows).outflow)}
              </strong>{" "}
              · net{" "}
              <strong
                className={`tabular-nums ${
                  cashTotals(journalRows).net >= 0 ? "text-ink" : "text-danger"
                }`}
              >
                {formatDA(cashTotals(journalRows).net)}
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* =====================================================================
           LES BOÎTES DE SAISIE
         ===================================================================== */}
      <Modal open={isDepositOpen} onClose={() => setIsDepositOpen(false)} title="Nouveau dépôt en caisse">
        <div className="space-y-4">
          <MoneyField label="Montant du dépôt (DA)" value={amount} onChange={setAmount} placeholder="Ex : 10 000" />
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Description *</label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex : fonds de roulement ou apport initial"
              className="rounded-xl"
            />
          </div>
          <CashCategoryPicker
            value={categoryId}
            onChange={setCategoryId}
            canManage={can("deposit") || can("withdraw")}
          />
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Date du dépôt *</label>
            <Input
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="rounded-xl"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="outline" onClick={() => setIsDepositOpen(false)}>
              Annuler
            </Button>
            <Button variant="success" onClick={handleDepositSubmit}>
              Confirmer le dépôt
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={isWithdrawOpen} onClose={() => setIsWithdrawOpen(false)} title="Nouveau retrait de caisse">
        <div className="space-y-4">
          <MoneyField label="Montant du retrait (DA)" value={amount} onChange={setAmount} placeholder="Ex : 5 000" />
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Description *</label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex : achat de fournitures"
              className="rounded-xl"
            />
          </div>
          <CashCategoryPicker
            value={categoryId}
            onChange={setCategoryId}
            canManage={can("deposit") || can("withdraw")}
          />
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Date du retrait *</label>
            <Input
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="rounded-xl"
            />
          </div>
          {amount > 0 && amount > balance && (
            <p className="flex items-start gap-1.5 rounded-xl border border-warning/35 bg-warning/5 p-2.5 text-[11px] font-semibold text-warning">
              <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
              Ce retrait dépasse le solde de {scopeLabel(scope)} ({formatDA(balance)}) : la caisse
              passera en négatif. À vous de voir — mais autant le savoir avant.
            </p>
          )}
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="outline" onClick={() => setIsWithdrawOpen(false)}>
              Annuler
            </Button>
            <Button variant="danger" onClick={handleWithdrawSubmit}>
              Confirmer le retrait
            </Button>
          </div>
        </div>
      </Modal>

      {/* ---- LA CORRECTION D'UN MOUVEMENT ---- */}
      <Modal open={isEditOpen} onClose={() => setIsEditOpen(false)} title="Modifier le mouvement">
        {selectedTx && (
          <div className="space-y-4">
            {/* CE QUE LA LIGNE REFLÈTE. Un mouvement qui vient d'une pièce tenue
                ailleurs ne peut pas changer de nature ici : le dire franchement
                vaut mieux que de proposer une liste qui romprait le lien. */}
            {!MANUAL_CASH_TYPES.includes(selectedTx.type) ? (
              <div className="rounded-xl border border-accent/30 bg-accent/5 p-3">
                <span className="flex items-center gap-1.5 text-[11px] font-bold text-accent-ink">
                  <Package className="h-3.5 w-3.5" /> {cashTypeLabel(selectedTx.type)}
                </span>
                <p className="mt-1 text-[10px] leading-relaxed text-muted">
                  Ce mouvement est le reflet d&apos;une pièce tenue ailleurs (un versement, une
                  paie, une vente). Son <strong>type ne se change pas</strong> — ce serait rompre
                  le lien avec la pièce qui l&apos;a produit. Le montant, le libellé et la date
                  restent corrigibles ; le sens, lui, est imposé par le type.
                </p>
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted">
                  Type de mouvement *
                </label>
                <Select
                  value={editType}
                  onChange={(e) => setEditType(e.target.value as CashTxType)}
                  className="w-full rounded-xl"
                >
                  {MANUAL_CASH_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {cashTypeLabel(t)}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <MoneyField
              label="Montant (DA)"
              value={editAmount}
              onChange={setEditAmount}
              hint={`Saisissez-le toujours en positif : le sens est imposé par le type (${
                signedCashAmount(
                  MANUAL_CASH_TYPES.includes(selectedTx.type) ? editType : selectedTx.type,
                  1,
                ) < 0
                  ? "une sortie"
                  : "une entrée"
              }).`}
            />

            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">Description *</label>
              <Input
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="rounded-xl"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">Date *</label>
              <Input
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="rounded-xl"
              />
              <p className="mt-1 text-[10px] text-muted">
                L&apos;heure de la saisie est conservée : corriger un libellé ne déplace pas la
                ligne dans le journal.
              </p>
            </div>

            {MANUAL_CASH_TYPES.includes(selectedTx.type) && (
              <CashCategoryPicker
                value={editCategoryId}
                onChange={setEditCategoryId}
                canManage={can("edit")}
              />
            )}

            {selectedTx.type === "expense" && (
              <p className="flex items-start gap-1.5 rounded-xl border border-warning/35 bg-warning/5 p-2.5 text-[10px] leading-relaxed text-warning">
                <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
                Cette sortie double une ligne du registre des dépenses. Pour que les deux restent
                d&apos;accord, corrigez-la depuis l&apos;écran <strong>Dépenses</strong> : la
                modification y met à jour la dépense ET sa sortie de caisse.
              </p>
            )}

            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Button variant="outline" onClick={() => setIsEditOpen(false)}>
                Annuler
              </Button>
              <Button onClick={handleSaveEdit}>Enregistrer</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ---- CE QU'IL Y A DERRIÈRE LE TOTAL QU'ON VIENT D'OUVRIR ---- */}
      {drill && (
        <CashDrillDown
          open
          onClose={() => setDrill(null)}
          title={drill.title}
          hint={drill.hint}
          icon={drill.icon}
          transactions={drill.transactions}
          balances={balances}
          detailOf={detailOf}
          searchDetailOf={searchDetailOf}
          categories={cashCategories}
          periodLabel={periodLabel}
        />
      )}
    </div>
  );
}

// =============================================================================
//  LES PETITES PIÈCES DE L'ÉCRAN
// =============================================================================

function scopeLabel(scope: "all" | "general" | "secondary"): string {
  return scope === "all"
    ? "la caisse (les deux)"
    : scope === "general"
      ? "la caisse générale"
      : "la caisse secondaire";
}

/** Une puce de filtre. */
function Chip({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`cursor-pointer rounded-xl border px-3 py-1.5 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
        on
          ? "border-accent/45 bg-accent/15 text-accent-ink"
          : "border-line text-muted hover:border-accent/30 hover:text-ink"
      }`}
    >
      {label}
    </button>
  );
}

/** Un montant saisi : toujours positif, le sens venant du type. */
function MoneyField({
  label,
  value,
  onChange,
  placeholder,
  hint,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-muted">{label} *</label>
      <Input
        type="number"
        min={0}
        value={value || ""}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value)))}
        placeholder={placeholder}
        className="rounded-xl"
      />
      {hint && <p className="mt-1 text-[10px] leading-relaxed text-muted">{hint}</p>}
    </div>
  );
}

/** Un des deux totaux qui encadrent le solde. */
function HeroSide({
  label,
  hint,
  value,
  flow,
  icon: Icon,
  onClick,
}: {
  label: string;
  hint: string;
  value: number;
  flow: "in" | "out";
  icon: LucideIcon;
  onClick: () => void;
}) {
  const inbound = flow === "in";
  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay: inbound ? 0.05 : 0.1 }}
      className={`group cursor-pointer rounded-2xl border p-5 text-start card-shadow transition-[transform,border-color] duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${
        inbound ? "border-success/25 bg-success/5" : "border-danger/25 bg-danger/5"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="block text-xs font-semibold text-muted">{label}</span>
          <strong
            className={`mt-2 block text-2xl font-black leading-none ${
              inbound ? "text-success" : "text-danger"
            }`}
          >
            {inbound ? "+" : "−"}
            {formatDA(value)}
          </strong>
        </div>
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ${
            inbound
              ? "bg-success/12 text-success ring-success/20"
              : "bg-danger/12 text-danger ring-danger/20"
          }`}
          aria-hidden="true"
        >
          <Icon className="h-5 w-5" />
        </span>
      </div>
      <span className="mt-2.5 flex items-center gap-1 text-[10px] text-muted">
        {hint}
        <ChevronRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
      </span>
    </motion.button>
  );
}

/** Un des trois totaux de la période. */
function PeriodTotal({
  label,
  value,
  flow,
  icon: Icon,
  onClick,
  signed = false,
}: {
  label: string;
  value: number;
  flow: "in" | "out";
  icon: LucideIcon;
  onClick: () => void;
  signed?: boolean;
}) {
  const inbound = flow === "in";
  const sign = signed ? (value > 0 ? "+" : value < 0 ? "−" : "") : inbound ? "+" : "−";
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-canvas/40 p-3.5 text-start transition-colors hover:border-accent/40 hover:bg-canvas/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
    >
      <div className="min-w-0">
        <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
          {label}
        </span>
        <strong
          className={`mt-1 block text-lg font-extrabold leading-none ${
            inbound ? "text-success" : "text-danger"
          }`}
        >
          {sign}
          {formatDA(Math.abs(value))}
        </strong>
      </div>
      <span className="flex items-center gap-1 text-muted">
        <Icon className={`h-4 w-4 ${inbound ? "text-success" : "text-danger"}`} />
        <ChevronRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
      </span>
    </button>
  );
}

/** Un bloc de cartes — « ce qui est entré », « ce qui est sorti ». */
function BucketBlock({
  title,
  subtitle,
  icon: Icon,
  flow,
  total,
  children,
}: {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  flow: "in" | "out";
  total: number;
  children: React.ReactNode;
}) {
  const inbound = flow === "in";
  return (
    <section>
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-bold text-ink">
          <Icon className={`h-3.5 w-3.5 ${inbound ? "text-success" : "text-danger"}`} />
          {title}
          <span className="font-normal text-muted">— {subtitle}</span>
        </h3>
        <span
          className={`rounded-xl px-2.5 py-1 text-[11px] font-extrabold tabular-nums ring-1 ${
            inbound
              ? "bg-success/10 text-success ring-success/25"
              : "bg-danger/10 text-danger ring-danger/25"
          }`}
        >
          {inbound ? "+" : "−"}
          {formatDA(total)}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        {children}
      </div>
    </section>
  );
}

/**
 * L'HISTORIQUE DES PAIEMENTS DES CHEVALIERS — le détail derrière la ligne de caisse.
 *
 * Le journal de caisse ne dit qu'une chose : « + 4 000 DA, Solde M2 — Amine
 * Benali ». C'est assez pour compter l'argent, jamais pour répondre à la
 * question qu'on pose vraiment six carte plus tard : QUI a payé, POUR QUEL
 * EMPLOI DU TEMPS, SUR QUEL CARTE, et QUAND exactement.
 *
 * Ce tableau lit donc les versements eux-mêmes (`payments`) plutôt que leur
 * reflet en caisse, et donne pour chacun le chevalier et son numéro d'inscription,
 * le montant, la date ET l'heure, la carte de l'emploi du temps crédité, et
 * l'emploi du temps lui-même — avec son groupe, ses jours et ses heures.
 *
 * La provenance est dite en clair, car trois d'entre elles ne font PAS entrer
 * d'argent dans le tiroir : une cotisation retenue sur le salaire d'un père, une
 * cotisation portée en dette sur lui, et une dette avancée par le club (dont la
 * sortie qui la finance est, elle, dans le journal).
 */
function StudentPaymentsHistory({
  from,
  to,
  query,
}: {
  from: string;
  to: string;
  query: string;
}) {
  const db = useData();
  const { payments, students, subscriptions, sessions } = db;
  const [source, setSource] = useState<"all" | PaymentSource>("all");

  const SOURCE_INFO: Record<PaymentSource, { label: string; style: string; hint: string }> = {
    cash: {
      label: "Famille (caisse)",
      style: "bg-success/15 text-success border border-success/30",
      hint: "Versé au guichet : l'argent est entré dans la caisse.",
    },
    teacher_salary: {
      label: "Retenu sur un salaire",
      style: "bg-accent/12 text-accent-ink border border-accent/30",
      hint: "Cotisation d'un fils d'entraîneur prise sur la paie de son père : aucun mouvement de caisse.",
    },
    teacher_debt: {
      label: "Porté sur un salaire",
      style: "bg-warning/15 text-warning border border-warning/30",
      hint: "Cotisation soldée d'avance au guichet et portée sur le salaire du père : elle sera retenue sur son prochain règlement.",
    },
    school_cash: {
      label: "Avancé par le club",
      style: "bg-danger/15 text-danger border border-danger/30",
      hint: "Le club a couvert la dette sur sa propre caisse ; la sortie qui l'a financée est dans le journal.",
    },
    transfer: {
      label: "Solde transféré",
      style: "bg-accent/15 text-accent-ink border border-accent/35",
      hint: "Le chevalier a été muté d'un emploi du temps à un autre : son solde a suivi. Aucun argent n'est entré ni sorti — c'est le même qui a changé de case.",
    },
  };

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return payments
      .filter((p) => {
        const day = p.date.substring(0, 10);
        if (day < from || day > to) return false;
        if (source !== "all" && (p.paidFrom ?? "cash") !== source) return false;
        if (!q) return true;
        const stu = students.find((s) => s.id === p.studentId);
        const sub = subscriptions.find((s) => s.id === p.subscriptionId);
        const ses = sub && sessions.find((s) => s.id === sub.sessionId);
        return [
          stu ? studentName(stu) : "",
          stu ? registrationNumberOf(db, stu) : "",
          ses ? ses.title || moduleName(db, ses.moduleId) : "",
          p.monthCode ?? "",
          p.description ?? "",
          String(p.amountPaid),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => b.date.localeCompare(a.date));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payments, students, subscriptions, sessions, from, to, query, source]);

  /** Ce que la période a réellement fait entrer dans le tiroir. */
  const cashedIn = rows
    .filter((p) => (p.paidFrom ?? "cash") === "cash")
    .reduce((s, p) => s + p.amountPaid, 0);
  const total = rows.reduce((s, p) => s + p.amountPaid, 0);

  return (
    <div className="border-b border-line p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
          <Receipt className="h-3.5 w-3.5 text-accent-ink" /> Historique des paiements des chevaliers (
          {rows.length})
        </h4>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={source}
            onChange={(e) => setSource(e.target.value as typeof source)}
            className="h-8 text-[11px] rounded-xl"
          >
            <option value="all">Toutes provenances</option>
            <option value="cash">Famille (caisse)</option>
            <option value="teacher_salary">Retenu sur un salaire</option>
            <option value="teacher_debt">Porté sur un salaire</option>
            <option value="school_cash">Avancé par le club</option>
          </Select>
          <span className="rounded-xl border border-success/30 bg-success/10 px-2.5 py-1 text-[10px] font-bold text-success">
            {formatDA(cashedIn)} encaissés
          </span>
          {total !== cashedIn && (
            <span className="rounded-xl border border-line bg-canvas px-2.5 py-1 text-[10px] font-bold text-muted">
              {formatDA(total)} portés aux chevaliers
            </span>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[900px] text-start text-[11px]">
          <thead className="bg-canvas/50">
            <tr className="text-[9px] font-bold uppercase tracking-wider text-muted">
              <th className="p-2.5">Date &amp; heure</th>
              <th className="p-2.5">Chevalier</th>
              <th className="p-2.5">Emploi du temps</th>
              <th className="p-2.5">Carte payée</th>
              <th className="p-2.5">Provenance</th>
              <th className="p-2.5">Libellé</th>
              <th className="p-2.5 text-end">Montant</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center italic text-muted">
                  Aucun paiement de chevalier sur cette période.
                </td>
              </tr>
            ) : (
              rows.map((p) => {
                const stu = students.find((s) => s.id === p.studentId);
                const sub = subscriptions.find((s) => s.id === p.subscriptionId);
                const ses = sub && sessions.find((s) => s.id === sub.sessionId);
                const info = SOURCE_INFO[(p.paidFrom ?? "cash") as PaymentSource];
                return (
                  <tr key={p.id} className="hover:bg-canvas/40">
                    <td className="p-2.5 font-mono text-[10px] text-muted">
                      <span className="block text-ink">{formatDateFr(p.date.substring(0, 10))}</span>
                      <span className="block">{p.date.substring(11, 16) || "—"}</span>
                    </td>
                    <td className="p-2.5">
                      <strong className="block text-ink">
                        {stu ? studentName(stu) : "Chevalier supprimé"}
                      </strong>
                      <span className="block font-mono text-[9px] text-muted">
                        {stu ? `N° ${registrationNumberOf(db, stu)}` : "—"}
                        {stu?.phone ? ` · ${stu.phone}` : ""}
                      </span>
                    </td>
                    <td className="p-2.5">
                      {ses ? (
                        <>
                          <strong className="block text-ink">
                            {ses.title || moduleName(db, ses.moduleId) || "Emploi du temps"}
                            {ses.archivedAt && (
                              <span className="ms-1 rounded bg-canvas px-1 py-0.5 text-[8px] font-bold text-muted">
                                supprimé
                              </span>
                            )}
                          </strong>
                          <span className="block text-[9px] text-muted">
                            Groupe {groupName(db, ses.groupId)} · {formatDays(ses.days) || "—"} ·{" "}
                            <span className="font-mono">{sessionTimeLabel(ses)}</span>
                          </span>
                        </>
                      ) : (
                        <span className="italic text-muted">Hors emploi du temps</span>
                      )}
                    </td>
                    <td className="p-2.5 font-mono">
                      {p.monthCode ? monthCodeLabel(p.monthCode) : "—"}
                    </td>
                    <td className="p-2.5">
                      <span
                        title={info.hint}
                        className={`rounded-xl px-2 py-1 text-[9px] font-bold ${info.style}`}
                      >
                        {info.label}
                      </span>
                    </td>
                    <td className="p-2.5 max-w-[260px] truncate text-muted">
                      {p.description || "—"}
                      {p.rest > 0 && (
                        <span className="ms-1 font-bold text-danger">
                          (reste {formatDA(p.rest)})
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 text-end font-mono font-extrabold tabular-nums text-success">
                      {formatDA(p.amountPaid)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}




/**
 * LE TABLEAU DES RUBRIQUES — et chaque rubrique s'ouvre.
 *
 * Une jauge par rubrique, toutes à la MÊME échelle (la plus lourde) : sans
 * cela, deux barres pleines vaudraient des sommes différentes et la
 * comparaison mentirait. Les chiffres sont là quand même — la jauge illustre le
 * rapport, elle ne le remplace pas.
 *
 * Et chaque ligne est un bouton : « 48 000 DA d'équipement » ne vaut que si on
 * peut voir lesquels.
 */
function CashCategoryBreakdown({
  rows,
  onOpen,
}: {
  rows: CashCategoryTotal[];
  onOpen: (row: CashCategoryTotal) => void;
}) {
  if (rows.length === 0) return null;

  const scale = Math.max(...rows.map((r) => Math.max(r.inflow, r.outflow)), 1);
  const totalIn = rows.reduce((n, r) => n + r.inflow, 0);
  const totalOut = rows.reduce((n, r) => n + r.outflow, 0);

  return (
    <div className="rounded-2xl border border-line bg-surface p-4 card-shadow">
      <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold text-ink">
        <Tag className="h-3.5 w-3.5 text-accent-ink" />
        Dépôts &amp; retraits par rubrique
        <span className="font-normal text-muted">
          — {rows.length} rubrique(s) ; cliquez pour voir les mouvements
        </span>
      </h3>

      <div className="grid gap-2 sm:grid-cols-2">
        {rows.map((r, i) => (
          <motion.button
            key={r.id || "unclassified"}
            type="button"
            onClick={() => onOpen(r)}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(i * 0.03, 0.24), duration: 0.26 }}
            className="group cursor-pointer rounded-xl border border-line bg-canvas/40 p-3 text-start transition-colors hover:border-accent/40 hover:bg-canvas/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-xs font-bold text-ink">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-line"
                  style={{ backgroundColor: r.color || "var(--text-muted)" }}
                  aria-hidden="true"
                />
                <span className="truncate">{r.name}</span>
                <span className="shrink-0 font-normal text-muted">({r.count})</span>
              </span>
              <span className="flex shrink-0 items-center gap-2.5 text-[11px] tabular-nums">
                {r.inflow > 0 && (
                  <span className="font-semibold text-success">+{formatDA(r.inflow)}</span>
                )}
                {r.outflow > 0 && (
                  <span className="font-semibold text-danger">−{formatDA(r.outflow)}</span>
                )}
                <span
                  className={`font-extrabold ${r.net >= 0 ? "text-ink" : "text-danger"}`}
                  title="Net de la rubrique"
                >
                  {formatDA(r.net)}
                </span>
                <ChevronRight className="h-3 w-3 text-accent-ink opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
              </span>
            </div>

            {/* Deux jauges, l'entrée puis la sortie, sur la même échelle. */}
            <div className="mt-2 flex h-1.5 gap-1 overflow-hidden rounded-full" aria-hidden="true">
              <span className="flex h-full flex-1 justify-end overflow-hidden rounded-full bg-success/15">
                <span
                  className="h-full rounded-full bg-success transition-[width] duration-500 motion-reduce:transition-none"
                  style={{ width: `${Math.round((r.inflow / scale) * 100)}%` }}
                />
              </span>
              <span className="flex h-full flex-1 overflow-hidden rounded-full bg-danger/15">
                <span
                  className="h-full rounded-full bg-danger transition-[width] duration-500 motion-reduce:transition-none"
                  style={{ width: `${Math.round((r.outflow / scale) * 100)}%` }}
                />
              </span>
            </div>
          </motion.button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-end gap-4 border-t border-line pt-2.5 text-[11px]">
        <span className="text-muted">
          Total dépôts{" "}
          <strong className="text-success tabular-nums">+{formatDA(totalIn)}</strong>
        </span>
        <span className="text-muted">
          Total retraits{" "}
          <strong className="text-danger tabular-nums">−{formatDA(totalOut)}</strong>
        </span>
        <span className="text-muted">
          Net{" "}
          <strong
            className={`tabular-nums ${totalIn - totalOut >= 0 ? "text-ink" : "text-danger"}`}
          >
            {formatDA(totalIn - totalOut)}
          </strong>
        </span>
      </div>
    </div>
  );
}
