/**
 * =============================================================================
 *  LA CAISSE — CE QUE CHAQUE MOUVEMENT PÈSE, ET OÙ IL SE RANGE
 * =============================================================================
 *
 *  L'écran de caisse posait ses totaux à la main, un `filter().reduce()` par
 *  carte. Trois choses en découlaient, et les trois mentaient :
 *
 *   1. UN TYPE OUBLIÉ NE SE VOYAIT PAS. Les dépôts manuels n'avaient pas de
 *      carte ; l'écurie et les autres dettes n'en avaient qu'au conditionnel.
 *      La somme des cartes ne valait donc pas le flux net affiché juste
 *      au-dessus, et rien ne le signalait.
 *   2. LE SOLDE CUMULÉ REPARTAIT DE ZÉRO à chaque filtre. La colonne
 *      « solde après » d'un onglet ne disait pas le solde de la caisse : elle
 *      disait la somme des lignes visibles, ce qui n'est le solde de rien.
 *   3. LE SIGNE D'UN MOUVEMENT POUVAIT S'INVERSER à la correction : la boîte
 *      de modification ignorait l'écurie et les autres dettes, et réécrivait un
 *      achat de cheval en POSITIF — une sortie devenue recette.
 *
 *  Ce fichier est la réponse : UN SEUL endroit décide du signe d'un type, du
 *  seau où il se range et de son libellé. Les écrans n'additionnent plus, ils
 *  lisent. Et comme les neuf seaux couvrent les onze types SANS recouvrement,
 *  leur somme vaut le flux net par construction — `cashBucketsReconcile()` le
 *  vérifie, et l'écran l'affiche.
 */

import type {
  CaisseKind,
  CashCategory,
  CashTransaction,
  CashTxType,
  Expense,
  ExpenseCategory,
} from "@/lib/types";
import { money } from "@/lib/utils";

// =============================================================================
//  CE QU'EST UN TYPE DE MOUVEMENT
// =============================================================================

/** Le sens OBLIGÉ d'un type : une dépense n'est jamais une recette. */
export type CashFlow = "in" | "out";

/** Les neuf seaux de lecture de la caisse — voir `CASH_BUCKETS`. */
export type CashBucketId =
  | "student_in"
  | "student_debt"
  | "teacher_out"
  | "expense_out"
  | "manual_in"
  | "manual_out"
  | "stable_in"
  | "stable_out"
  | "other_debt_in";

export interface CashTypeMeta {
  /** le libellé lisible — celui des pastilles et des recherches */
  label: string;
  /** la forme courte, pour les tableaux serrés */
  short: string;
  /** le sens imposé : c'est lui qui redresse un signe saisi à l'envers */
  flow: CashFlow;
  /** le seau de lecture auquel ce type appartient, et lui seul */
  bucket: CashBucketId;
  /**
   * Le type se saisit-il à la main depuis l'écran de caisse ?
   *
   * Les autres sont le REFLET d'une pièce tenue ailleurs — un versement de
   * chevalier, une paie, une vente de cheval. On peut en corriger le libellé
   * ou la date, jamais en changer la nature : ce serait rompre le lien avec la
   * pièce qui l'a produit.
   */
  manual: boolean;
}

/**
 * LE DICTIONNAIRE DES TYPES — la seule source de vérité.
 *
 * Il est écrit comme un `Record<CashTxType, …>` exprès : ajouter un type à
 * `CashTxType` sans le décrire ici ne compile pas. C'est ce qui empêche un
 * douzième type d'apparaître demain sans carte, sans pastille et sans total.
 */
export const CASH_TYPE_META: Record<CashTxType, CashTypeMeta> = {
  deposit: {
    label: "Dépôt manuel",
    short: "Dépôt",
    flow: "in",
    bucket: "manual_in",
    manual: true,
  },
  withdraw: {
    label: "Retrait manuel",
    short: "Retrait",
    flow: "out",
    bucket: "manual_out",
    manual: true,
  },
  expense: {
    label: "Dépense du club",
    short: "Dépense",
    flow: "out",
    bucket: "expense_out",
    manual: true,
  },
  student_payment: {
    label: "Paiement d'un chevalier",
    short: "Chevalier",
    flow: "in",
    bucket: "student_in",
    manual: false,
  },
  teacher_payment: {
    label: "Règlement entraîneur / staff",
    short: "Règlement",
    flow: "out",
    bucket: "teacher_out",
    manual: false,
  },
  acompte: {
    label: "Acompte entraîneur / staff",
    short: "Acompte",
    flow: "out",
    bucket: "teacher_out",
    manual: false,
  },
  student_debt: {
    label: "Dette d'un chevalier avancée par le club",
    short: "Dette avancée",
    flow: "out",
    bucket: "student_debt",
    manual: false,
  },
  horse_purchase: {
    label: "Achat d'un cheval",
    short: "Achat cheval",
    flow: "out",
    bucket: "stable_out",
    manual: false,
  },
  horse_sale: {
    label: "Vente d'un cheval",
    short: "Vente cheval",
    flow: "in",
    bucket: "stable_in",
    manual: false,
  },
  horse_expense: {
    label: "Dépense d'écurie",
    short: "Écurie",
    flow: "out",
    bucket: "stable_out",
    manual: false,
  },
  horse_owner_payment: {
    label: "Règlement d'un propriétaire",
    short: "Propriétaire",
    flow: "in",
    bucket: "stable_in",
    manual: false,
  },
  other_debt_payment: {
    label: "Règlement d'une autre dette",
    short: "Autre dette",
    flow: "in",
    bucket: "other_debt_in",
    manual: false,
  },
};

/** Le libellé d'un type — et le code lui-même si un jour il en arrivait un
 *  inconnu, plutôt qu'une case vide. */
export function cashTypeLabel(type: CashTxType | string): string {
  return CASH_TYPE_META[type as CashTxType]?.label ?? String(type);
}

export function cashTypeShort(type: CashTxType | string): string {
  return CASH_TYPE_META[type as CashTxType]?.short ?? String(type);
}

/** Les types qu'on peut saisir — et donc choisir — à la main. */
export const MANUAL_CASH_TYPES: CashTxType[] = (
  Object.keys(CASH_TYPE_META) as CashTxType[]
).filter((t) => CASH_TYPE_META[t].manual);

/**
 * LE SIGNE QU'UN MONTANT DOIT PORTER POUR SON TYPE.
 *
 * Donnez-lui 5 000 ou −5 000 : il rend −5 000 pour un retrait et +5 000 pour un
 * dépôt. C'est ce qui rend impossible la correction qui transformait un achat
 * de cheval en recette, parce que le formulaire ne connaissait pas ce type.
 */
export function signedCashAmount(type: CashTxType, amount: number): number {
  const magnitude = Math.abs(money(amount));
  return CASH_TYPE_META[type]?.flow === "out" ? -magnitude : magnitude;
}

/** Le mouvement est-il porté par la caisse qu'on regarde ? Un mouvement SANS
 *  caisse est antérieur à la distinction : il appartient à la générale. */
export function caisseOf(tx: CashTransaction): CaisseKind {
  return tx.caisse ?? "general";
}

// =============================================================================
//  LES TOTAUX
// =============================================================================

export interface CashTotals {
  /** la somme des montants POSITIFS */
  inflow: number;
  /** la somme des montants négatifs, rendue positive pour se lire */
  outflow: number;
  /** inflow − outflow */
  net: number;
  count: number;
}

export function cashTotals(transactions: readonly CashTransaction[]): CashTotals {
  let inflow = 0;
  let outflow = 0;
  for (const tx of transactions) {
    const value = money(tx.amount);
    if (value >= 0) inflow += value;
    else outflow += -value;
  }
  return {
    inflow: money(inflow),
    outflow: money(outflow),
    net: money(inflow - outflow),
    count: transactions.length,
  };
}

// =============================================================================
//  LES NEUF SEAUX
// =============================================================================

export interface CashBucketDef {
  id: CashBucketId;
  /** le titre de la carte */
  label: string;
  /** ce que la carte explique en une ligne, sous le chiffre */
  hint: string;
  /** le sens du seau : il décide de la couleur et du signe affiché */
  flow: CashFlow;
  /** les types qui tombent dedans — déduits du dictionnaire, jamais recopiés */
  types: CashTxType[];
}

/**
 * LES SEAUX, DANS L'ORDRE OÙ ILS SE LISENT.
 *
 * Neuf cartes pour onze types, chaque type dans un seul seau : la somme des
 * neuf nets EST le flux net de la période. C'est tout l'intérêt — une carte
 * manquante se verrait aussitôt, puisque le total ne tomberait plus juste.
 */
const BUCKET_ORDER: Array<Omit<CashBucketDef, "types">> = [
  {
    id: "student_in",
    label: "Encaissements chevaliers",
    hint: "Cotisations et soldes versés au comptoir",
    flow: "in",
  },
  {
    id: "manual_in",
    label: "Dépôts manuels",
    hint: "Apports et fonds de roulement saisis à la main",
    flow: "in",
  },
  {
    id: "stable_in",
    label: "Écurie — entrées",
    hint: "Ventes de chevaux et règlements des propriétaires",
    flow: "in",
  },
  {
    id: "other_debt_in",
    label: "Autres dettes réglées",
    hint: "Règlements qui n'appartiennent à aucune cotisation",
    flow: "in",
  },
  {
    id: "teacher_out",
    label: "Règlements entraîneurs & staff",
    hint: "Paies de cartes et acomptes versés",
    flow: "out",
  },
  {
    id: "expense_out",
    label: "Dépenses du club",
    hint: "Factures et achats portés au registre des dépenses",
    flow: "out",
  },
  {
    id: "manual_out",
    label: "Retraits manuels",
    hint: "Sorties d'espèces saisies à la main",
    flow: "out",
  },
  {
    id: "stable_out",
    label: "Écurie — sorties",
    hint: "Achats de chevaux et entretien des chevaux du club",
    flow: "out",
  },
  {
    id: "student_debt",
    label: "Dettes avancées par le club",
    hint: "Ce que le club a couvert sur sa propre caisse",
    flow: "out",
  },
];

export const CASH_BUCKETS: CashBucketDef[] = BUCKET_ORDER.map((def) => ({
  ...def,
  types: (Object.keys(CASH_TYPE_META) as CashTxType[]).filter(
    (t) => CASH_TYPE_META[t].bucket === def.id,
  ),
}));

export function bucketOf(type: CashTxType): CashBucketId | undefined {
  return CASH_TYPE_META[type]?.bucket;
}

export interface CashBucketRow extends CashBucketDef {
  /** les mouvements du seau, tels qu'on les lira dans la boîte de détail */
  transactions: CashTransaction[];
  totals: CashTotals;
  /** le montant à AFFICHER sur la carte : positif, le sens étant dit par
   *  `flow` et par la couleur. Un seau « out » montre ce qui est sorti. */
  amount: number;
}

/**
 * LES NEUF SEAUX D'UN LOT DE MOUVEMENTS.
 *
 * Les seaux vides sont rendus eux aussi : une carte à zéro est une information
 * (« rien n'est sorti pour l'écurie cette semaine »), et la faire disparaître
 * était justement ce qui empêchait de vérifier que les cartes tombent juste.
 */
export function cashBuckets(transactions: readonly CashTransaction[]): CashBucketRow[] {
  const byBucket = new Map<CashBucketId, CashTransaction[]>();
  for (const def of CASH_BUCKETS) byBucket.set(def.id, []);
  for (const tx of transactions) {
    const id = bucketOf(tx.type);
    if (!id) continue;
    byBucket.get(id)?.push(tx);
  }
  return CASH_BUCKETS.map((def) => {
    const rows = byBucket.get(def.id) ?? [];
    const totals = cashTotals(rows);
    return {
      ...def,
      transactions: rows,
      totals,
      amount: def.flow === "out" ? totals.outflow : totals.inflow,
    };
  });
}

/**
 * LES NEUF SEAUX TOMBENT-ILS JUSTE ?
 *
 * La somme de leurs nets doit valoir, au centime, le net du lot entier. Si un
 * type échappait aux seaux, l'écart le dirait — et l'écran le montre plutôt
 * que de l'enterrer.
 */
export function cashBucketsReconcile(
  transactions: readonly CashTransaction[],
): { ok: boolean; gap: number; bucketsNet: number; net: number; unknown: CashTransaction[] } {
  const rows = cashBuckets(transactions);
  const bucketsNet = money(rows.reduce((sum, r) => sum + r.totals.net, 0));
  const net = cashTotals(transactions).net;
  const unknown = transactions.filter((tx) => !bucketOf(tx.type));
  return {
    ok: money(bucketsNet - net) === 0 && unknown.length === 0,
    gap: money(net - bucketsNet),
    bucketsNet,
    net,
    unknown: [...unknown],
  };
}

// =============================================================================
//  LE SOLDE APRÈS CHAQUE MOUVEMENT — LE VRAI
// =============================================================================

/**
 * LE SOLDE DE LA CAISSE APRÈS CHAQUE MOUVEMENT.
 *
 * Calculé sur TOUT l'historique du périmètre demandé, puis lu par identifiant.
 * C'est ce qui fait qu'une ligne du 3 mars garde le même « solde après » qu'on
 * la regarde dans l'onglet des chevaliers, dans un filtre d'une semaine ou
 * dans tout l'historique — alors que l'ancien cumul, calculé sur les seules
 * lignes visibles, changeait de valeur à chaque clic.
 *
 * `scope` restreint le périmètre à une caisse. L'argent n'est pas séparé — les
 * deux caisses alimentent la même trésorerie — mais une caisse secondaire veut
 * pouvoir lire SON propre cumul, et le dire.
 */
export function runningBalances(
  all: readonly CashTransaction[],
  scope: CaisseKind | "all" = "all",
): Map<string, number> {
  const chrono = all
    .filter((tx) => scope === "all" || caisseOf(tx) === scope)
    // À date égale, l'identifiant tranche : sans cela deux mouvements de la
    // même seconde échangeaient leur place d'un rendu à l'autre, et la colonne
    // du solde sautait sous les yeux.
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const out = new Map<string, number>();
  let running = 0;
  for (const tx of chrono) {
    running = money(running + money(tx.amount));
    out.set(tx.id, running);
  }
  return out;
}

/** Le solde d'un périmètre, tous mouvements confondus. */
export function cashBalance(
  all: readonly CashTransaction[],
  scope: CaisseKind | "all" = "all",
): number {
  return money(
    all
      .filter((tx) => scope === "all" || caisseOf(tx) === scope)
      .reduce((sum, tx) => sum + money(tx.amount), 0),
  );
}

// =============================================================================
//  LA PÉRIODE AFFICHÉE
// =============================================================================

export type CashPeriod = "all" | "today" | "week" | "month" | "year" | "custom";

export interface CashRange {
  from: string;
  to: string;
}

/** `YYYY-MM-DD` sur l'horloge du poste — jamais en UTC, sinon un encaissement
 *  du soir se range la veille ou le lendemain selon le fuseau. */
export function localDay(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * LES BORNES DE LA PÉRIODE — CALCULÉES ICI, ET NULLE PART AILLEURS.
 *
 * L'écran les calculait DEUX fois : une pour filtrer le journal, une pour les
 * tableaux de détail. Les deux formules se ressemblaient assez pour qu'on les
 * croie égales, et assez peu pour qu'elles ne le soient pas toujours.
 */
export function periodRange(
  period: CashPeriod,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date(),
): CashRange {
  const today = localDay(now);
  switch (period) {
    case "all":
      return { from: "0000-01-01", to: "9999-12-31" };
    case "today":
      return { from: today, to: today };
    case "week": {
      const start = new Date(now);
      start.setDate(now.getDate() - 6); // aujourd'hui compris = 7 jours
      return { from: localDay(start), to: today };
    }
    case "month":
      return { from: localDay(new Date(now.getFullYear(), now.getMonth(), 1)), to: today };
    case "year":
      return { from: localDay(new Date(now.getFullYear(), 0, 1)), to: today };
    case "custom":
    default: {
      const from = customStart || "0000-01-01";
      const to = customEnd || today;
      // Des bornes saisies à l'envers ne doivent pas rendre un écran vide :
      // l'intention est évidente, on les remet dans l'ordre.
      return from <= to ? { from, to } : { from: to, to: from };
    }
  }
}

export function inRange(dateIso: string, range: CashRange): boolean {
  const day = dateIso.slice(0, 10);
  return day >= range.from && day <= range.to;
}

// =============================================================================
//  LA RECHERCHE
// =============================================================================

/**
 * TOUT CE QU'UNE LIGNE DE CAISSE DONNE À CHERCHER.
 *
 * La recherche portait sur `tx.type` — le code, « student_payment ». Taper
 * « chevalier », le mot que l'écran affiche, ne trouvait donc rien. Elle porte
 * maintenant sur le libellé, la rubrique, la caisse et le détail de la pièce.
 */
export function cashSearchText(
  tx: CashTransaction,
  categories: readonly CashCategory[] = [],
  detail = "",
): string {
  const category = tx.categoryId
    ? categories.find((c) => c.id === tx.categoryId)?.name ?? ""
    : "";
  const raw = [
    tx.description,
    cashTypeLabel(tx.type),
    tx.type,
    category,
    caisseOf(tx) === "secondary" ? "caisse secondaire" : "caisse générale",
    detail,
    String(Math.abs(money(tx.amount))),
    tx.date.slice(0, 10),
  ]
    .join(" ")
    .toLowerCase();
  // Le texte tel quel, puis sa forme NORMALISÉE : accents, variantes des
  // lettres arabes, chiffres arabes… — c'est elle que `matchesCashSearch` lit.
  return `${raw} ${normalizeSearch(raw)}`;
}

/** Les signes invisibles de mise en page (sens d'écriture, espaces de largeur nulle). */
const INVISIBLES = /[​-‏‪-‮⁦-⁩﻿]/g;
/** Les voyelles et signes diacritiques arabes, la hamza suscrite comprise. */
const ARABIC_MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g;

/**
 * UN TEXTE RAMENÉ À CE QU'ON TAPE AU CLAVIER, pour que la recherche trouve.
 *
 * Un nom s'écrit de dix façons et la caisse ne doit en rater aucune :
 *  - les accents disparaissent (« Équipement » = « equipement ») ;
 *  - l'arabe est ramené à ses lettres de base : أ إ آ ٱ → ا, ى ئ → ي, ؤ → و,
 *    ة → ه, sans voyelles (harakat) ni tatweel (ـ) — « إلياس » se trouve en
 *    tapant « الياس », « داوود » reste « داوود » ;
 *  - les chiffres arabes (٠١٢…) deviennent 0 1 2… — un téléphone saisi sur un
 *    clavier arabe se retrouve ;
 *  - les marques invisibles de sens d'écriture, qu'un copier-coller glisse
 *    dans un nom arabe, sont retirées ;
 *  - casse et espaces multiples ne comptent plus.
 */
export function normalizeSearch(input: string): string {
  return (input ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(ARABIC_MARKS, "")
    .replace(INVISIBLES, "")
    .replace(/ـ/g, "")
    .replace(/[آأإٱ]/g, "ا")
    .replace(/[ىئ]/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * LES FORMES SOUS LESQUELLES ON CHERCHE UN TÉLÉPHONE : tel quel, chiffres
 * collés (« 0770 93 70 30 » → « 0770937030 »), et en international
 * (« 213770937030 ») — et inversement.
 */
export function phoneSearchForms(phone?: string): string[] {
  const compact = normalizeSearch(phone ?? "").replace(/\D/g, "");
  if (!compact) return [];
  const forms = new Set([compact]);
  if (compact.startsWith("213")) forms.add(`0${compact.slice(3)}`);
  else if (compact.startsWith("0")) forms.add(`213${compact.slice(1)}`);
  return [...forms];
}

/**
 * LA LIGNE RÉPOND-ELLE À LA RECHERCHE ?
 *
 * Chaque MOT tapé doit s'y trouver, dans n'importe quel ordre : « اداود الياس »
 * trouve « الياس اداود », « engagement yacine » trouve « Frais « Engagement » —
 * Yacine Amrani ». Un « + » de numéro international est ignoré.
 */
export function matchesCashSearch(haystack: string, query: string): boolean {
  const tokens = normalizeSearch(query)
    .split(" ")
    .map((t) => (/^\+\d/.test(t) ? t.slice(1) : t))
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const text = normalizeSearch(haystack);
  return tokens.every((t) => text.includes(t));
}

// =============================================================================
//  LE LIEN ENTRE UNE DÉPENSE ET SA LIGNE DE CAISSE
// =============================================================================

/**
 * L'IDENTIFIANT DE CAISSE D'UNE DÉPENSE — DÉDUIT, PAS STOCKÉ.
 *
 * Une dépense et sa sortie de caisse sont une seule et même chose vue de deux
 * écrans. Elles n'étaient pourtant reliées par RIEN : la caisse retrouvait la
 * dépense en comparant une date et un montant, ce qui échouait dès qu'une
 * dépense était antidatée — et la modifier ou l'effacer laissait la caisse
 * sur l'ancien chiffre, pour toujours.
 *
 * Le lien est maintenant l'IDENTIFIANT lui-même, dérivé de celui de la
 * dépense, exactement comme l'écurie le fait déjà pour ses chevaux
 * (`csh-horse-…`), ses ventes (`csh-hsale-…`) et ses dépenses (`csh-hex-…`).
 * Aucune colonne à ajouter : la clé primaire porte le lien.
 */
export function expenseCashId(expenseId: string): string {
  return `csh-exp-${expenseId}`;
}

// =============================================================================
//  LE LIEN ENTRE UN VERSEMENT DE CHEVALIER ET SA LIGNE DE CAISSE
// =============================================================================

const PAYMENT_CASH_PREFIX = "csh-pay-";
const PAYMENT_CASH_CLUB_SUFFIX = "--club";

/**
 * L'IDENTIFIANT DE CAISSE D'UN VERSEMENT DE CHEVALIER — DÉDUIT, PAS STOCKÉ.
 *
 * La ligne de caisse et la ligne d'historique du chevalier n'étaient reliées
 * que par « même seconde, même montant ». Deux frais de même montant réglés
 * d'un seul clic (un engagement et une tenue à 3 000 DA) se confondaient, et la
 * caisse pouvait annoncer le mauvais chevalier ou n'en annoncer aucun — la
 * recherche par son nom ou son téléphone ne trouvait alors rien.
 *
 * Le lien est maintenant la CLÉ PRIMAIRE elle-même, comme pour les dépenses :
 * aucune colonne à ajouter. `side = "club"` désigne la sortie qui finance une
 * dette avancée par le club (le pendant `student_debt` du même versement).
 */
export function studentPaymentCashId(paymentId: string, side?: "club"): string {
  return `${PAYMENT_CASH_PREFIX}${paymentId}${side === "club" ? PAYMENT_CASH_CLUB_SUFFIX : ""}`;
}

/** Le versement qu'une ligne de caisse porte, quand elle a été écrite liée. */
export function paymentIdOfCashRow(cashId: string): string | undefined {
  if (!cashId.startsWith(PAYMENT_CASH_PREFIX)) return undefined;
  const rest = cashId.slice(PAYMENT_CASH_PREFIX.length);
  return rest.endsWith(PAYMENT_CASH_CLUB_SUFFIX)
    ? rest.slice(0, -PAYMENT_CASH_CLUB_SUFFIX.length)
    : rest;
}

/**
 * LA LIGNE DE CAISSE D'UN VERSEMENT : par son identifiant déduit d'abord, puis
 * — pour les lignes écrites avant ce lien — par le repère historique « même
 * horodatage, même montant ».
 */
export function cashRowForPayment(
  payment: { id: string; date: string; amountPaid: number },
  cash: readonly CashTransaction[],
): CashTransaction | undefined {
  const linked = cash.find((c) => c.id === studentPaymentCashId(payment.id));
  if (linked) return linked;
  const amount = money(payment.amountPaid || 0);
  if (amount <= 0) return undefined;
  return cash.find(
    (c) =>
      c.type === "student_payment" &&
      !paymentIdOfCashRow(c.id) &&
      c.date === payment.date &&
      money(c.amount) === amount,
  );
}

/** Le libellé d'une dépense, réduit à ce qui permet de la reconnaître. */
function nameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * LES DÉPENSES ET LEURS SORTIES DE CAISSE, APPARIÉES UNE À UNE.
 *
 * L'appariement doit être une BIJECTION : une dépense a au plus une sortie, et
 * une sortie appartient à au plus une dépense. C'est ce qui manquait au
 * rapprochement d'origine — il comparait une date et un montant, sans rien
 * consommer, si bien que trois factures d'eau de 3 400 DA pointaient toutes la
 * même sortie, celle de septembre. La colonne « sortie de caisse » annonçait
 * alors, pour une dépense de décembre, un mouvement de septembre.
 *
 * Trois passes, de la plus sûre à la plus faible, chacune ne prenant que des
 * lignes encore libres :
 *
 *  1. L'IDENTIFIANT DÉRIVÉ (`csh-exp-…`). Tout ce qui s'écrit désormais passe
 *     par là, et ne peut pas se tromper.
 *  2. MÊME JOUR, MÊME MONTANT, MÊME LIBELLÉ. C'est l'écriture d'avant, quand la
 *     dépense était saisie le jour où elle a eu lieu.
 *  3. MÊME MONTANT, MÊME LIBELLÉ, LA DATE LA PLUS PROCHE. C'est l'écriture
 *     d'avant quand la dépense était antidatée : sa sortie portait le jour de
 *     la SAISIE. La plus proche est la seule réponse défendable — et elle est
 *     prise une fois pour toutes.
 */
export function pairExpenseCash(
  expenses: readonly Expense[],
  cash: readonly CashTransaction[],
): Map<string, CashTransaction> {
  const pool = cash.filter((c) => c.type === "expense");
  const byId = new Map(pool.map((c) => [c.id, c]));
  const taken = new Set<string>();
  const out = new Map<string, CashTransaction>();

  const pending: Expense[] = [];

  // 1 — l'identifiant dérivé
  for (const exp of expenses) {
    const row = byId.get(expenseCashId(exp.id));
    if (row && !taken.has(row.id)) {
      taken.add(row.id);
      out.set(exp.id, row);
    } else {
      pending.push(exp);
    }
  }
  if (pending.length === 0) return out;

  /** Les lignes libres, rangées par montant et libellé — l'index des deux
   *  passes suivantes. */
  const free = new Map<string, CashTransaction[]>();
  for (const row of pool) {
    if (taken.has(row.id)) continue;
    const key = `${money(Math.abs(row.amount))}`;
    const list = free.get(key);
    if (list) list.push(row);
    else free.set(key, [row]);
  }

  const dayOf = (iso: string) => iso.slice(0, 10);
  const stillPending: Expense[] = [];

  // 2 — même jour, même montant, même libellé
  for (const exp of pending) {
    const key = nameKey(exp.name);
    const row = (free.get(`${money(exp.amount)}`) ?? []).find(
      (c) =>
        !taken.has(c.id) &&
        dayOf(c.date) === dayOf(exp.date) &&
        nameKey(c.description).includes(key),
    );
    if (row) {
      taken.add(row.id);
      out.set(exp.id, row);
    } else {
      stillPending.push(exp);
    }
  }

  // 3 — même montant, même libellé, la date la plus proche
  for (const exp of stillPending) {
    const key = nameKey(exp.name);
    const expDay = dayOf(exp.date);
    let best: CashTransaction | undefined;
    let bestGap = Infinity;
    for (const c of free.get(`${money(exp.amount)}`) ?? []) {
      if (taken.has(c.id)) continue;
      if (!nameKey(c.description).includes(key)) continue;
      const gap = Math.abs(
        new Date(`${dayOf(c.date)}T00:00:00Z`).getTime() -
          new Date(`${expDay}T00:00:00Z`).getTime(),
      );
      if (gap < bestGap) {
        best = c;
        bestGap = gap;
      }
    }
    if (best) {
      taken.add(best.id);
      out.set(exp.id, best);
    }
  }

  return out;
}

/**
 * LA LIGNE DE CAISSE D'UNE DÉPENSE — pour une dépense isolée.
 *
 * Même règle que `pairExpenseCash`, en une seule passe. Un écran qui en affiche
 * une LISTE doit employer `pairExpenseCash` : lui seul garantit qu'une même
 * sortie ne sera pas revendiquée par deux dépenses.
 */
export function cashRowForExpense(
  expense: Pick<Expense, "id" | "name" | "amount" | "date">,
  cash: readonly CashTransaction[],
): CashTransaction | undefined {
  const byId = cash.find((c) => c.id === expenseCashId(expense.id));
  if (byId) return byId;

  const key = nameKey(expense.name);
  const day = expense.date.slice(0, 10);
  const target = money(expense.amount);
  const candidates = cash.filter(
    (c) =>
      c.type === "expense" &&
      money(Math.abs(c.amount)) === target &&
      nameKey(c.description).includes(key),
  );
  return (
    candidates.find((c) => c.date.slice(0, 10) === day) ??
    candidates.sort(
      (a, b) =>
        Math.abs(a.date.slice(0, 10).localeCompare(day)) -
        Math.abs(b.date.slice(0, 10).localeCompare(day)),
    )[0]
  );
}

/** La dépense derrière une sortie de caisse — le même lien, dans l'autre sens. */
export function expenseForCashRow(
  tx: CashTransaction,
  expenses: readonly Expense[],
): Expense | undefined {
  if (tx.type !== "expense") return undefined;
  const direct = expenses.find((e) => expenseCashId(e.id) === tx.id);
  if (direct) return direct;
  const key = nameKey(tx.description);
  const target = money(Math.abs(tx.amount));
  const day = tx.date.slice(0, 10);
  const candidates = expenses.filter(
    (e) => money(e.amount) === target && key.includes(nameKey(e.name)),
  );
  return (
    candidates.find((e) => e.date.slice(0, 10) === day) ??
    (candidates.length === 1 ? candidates[0] : undefined)
  );
}

/** Le libellé que porte la ligne de caisse d'une dépense — écrit ici pour que
 *  la création et la modification ne puissent pas en donner deux versions. */
export function expenseCashDescription(name: string, categoryName?: string): string {
  const label = categoryName?.trim();
  return `Dépense : ${name.trim()}${label ? ` (${label})` : ""}`;
}

// =============================================================================
//  LES DÉPENSES, RANGÉES PAR CATÉGORIE
// =============================================================================

export interface ExpenseCategoryTotal {
  /** "" = non classée */
  id: string;
  name: string;
  total: number;
  count: number;
  /** la dernière dépense de la catégorie, pour dire « depuis quand » */
  lastDate?: string;
}

/**
 * LE TOTAL PAR CATÉGORIE DE DÉPENSE.
 *
 * Les catégories SANS dépense sont rendues aussi — c'est ce qui permet à
 * l'écran de les proposer à la modification et de dire lesquelles sont
 * supprimables sans rien perdre.
 */
export function expensesByCategory(
  expenses: readonly Expense[],
  categories: readonly ExpenseCategory[],
): ExpenseCategoryTotal[] {
  const known = new Map(categories.map((c) => [c.id, c.name]));
  const rows = new Map<string, ExpenseCategoryTotal>();
  for (const c of categories) {
    rows.set(c.id, { id: c.id, name: c.name, total: 0, count: 0 });
  }
  for (const e of expenses) {
    const key = e.categoryId && known.has(e.categoryId) ? e.categoryId : "";
    let row = rows.get(key);
    if (!row) {
      row = { id: key, name: key ? known.get(key) ?? "—" : "Non classée", total: 0, count: 0 };
      rows.set(key, row);
    }
    row.total = money(row.total + money(e.amount));
    row.count += 1;
    if (!row.lastDate || e.date > row.lastDate) row.lastDate = e.date;
  }
  return [...rows.values()].sort((a, b) => {
    // « Non classée » ferme la marche, quel que soit son poids.
    if (a.id === "") return 1;
    if (b.id === "") return -1;
    return b.total - a.total || a.name.localeCompare(b.name);
  });
}

/** Combien de dépenses chaque catégorie porte — ce qui la rend supprimable ou
 *  non, et ce que l'écran affiche avant de demander confirmation. */
export function expenseCategoryUsage(
  expenses: readonly Expense[],
): Map<string, { count: number; total: number }> {
  const map = new Map<string, { count: number; total: number }>();
  for (const e of expenses) {
    if (!e.categoryId) continue;
    const cur = map.get(e.categoryId) ?? { count: 0, total: 0 };
    cur.count += 1;
    cur.total = money(cur.total + money(e.amount));
    map.set(e.categoryId, cur);
  }
  return map;
}
