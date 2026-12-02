import { describe, it, expect, beforeEach } from "vitest";
import { useData } from "@/lib/store/data";
import { buildSeed } from "@/tests/fixtures/seed";
import {
  CASH_BUCKETS,
  CASH_TYPE_META,
  MANUAL_CASH_TYPES,
  cashBalance,
  cashBuckets,
  cashBucketsReconcile,
  cashRowForExpense,
  cashSearchText,
  cashTotals,
  cashTypeLabel,
  expenseCashId,
  expenseForCashRow,
  expensesByCategory,
  localDay,
  pairExpenseCash,
  periodRange,
  runningBalances,
  signedCashAmount,
} from "@/lib/cash";
import type { CashTransaction, CashTxType, Expense } from "@/lib/types";

/**
 * LA CAISSE — CE QUE SES CHIFFRES DOIVENT DIRE.
 *
 * Les totaux de l'écran étaient posés à la main, un `filter().reduce()` par
 * carte : un type oublié ne se voyait pas, le solde cumulé repartait de zéro à
 * chaque filtre, et une correction pouvait inverser le signe d'un achat de
 * cheval. Ces tests verrouillent les trois.
 */

const tx = (over: Partial<CashTransaction> & { id: string }): CashTransaction => ({
  type: "deposit",
  amount: 0,
  date: "2026-03-01T10:00:00.000Z",
  description: "",
  ...over,
});

describe("le signe d'un mouvement", () => {
  it("impose le sens du type, quel que soit le signe saisi", () => {
    // Le bogue : la boîte de correction ne connaissait ni l'écurie ni les
    // autres dettes, et réécrivait un ACHAT de cheval en positif.
    expect(signedCashAmount("horse_purchase", 90000)).toBe(-90000);
    expect(signedCashAmount("horse_purchase", -90000)).toBe(-90000);
    expect(signedCashAmount("horse_sale", -90000)).toBe(90000);
    expect(signedCashAmount("withdraw", 500)).toBe(-500);
    expect(signedCashAmount("deposit", -500)).toBe(500);
    expect(signedCashAmount("other_debt_payment", -1)).toBe(1);
  });

  it("décrit les onze types, sans en oublier un", () => {
    const types: CashTxType[] = [
      "deposit",
      "withdraw",
      "expense",
      "student_payment",
      "teacher_payment",
      "acompte",
      "student_debt",
      "horse_purchase",
      "horse_sale",
      "horse_expense",
      "horse_owner_payment",
      "other_debt_payment",
    ];
    for (const t of types) {
      expect(CASH_TYPE_META[t], t).toBeTruthy();
      expect(cashTypeLabel(t)).not.toBe(t);
    }
    expect(Object.keys(CASH_TYPE_META)).toHaveLength(types.length);
    // Seuls le dépôt, le retrait et la dépense se saisissent à la main.
    expect(MANUAL_CASH_TYPES.sort()).toEqual(["deposit", "expense", "withdraw"]);
  });
});

describe("les neuf seaux de lecture", () => {
  it("rangent chaque type une fois et une seule", () => {
    const seen = new Map<CashTxType, number>();
    for (const bucket of CASH_BUCKETS) {
      for (const t of bucket.types) seen.set(t, (seen.get(t) ?? 0) + 1);
    }
    expect(seen.size).toBe(Object.keys(CASH_TYPE_META).length);
    for (const [type, times] of seen) expect(times, type).toBe(1);
  });

  it("tombent juste : la somme des nets vaut le net du lot", () => {
    const rows: CashTransaction[] = [
      tx({ id: "a", type: "deposit", amount: 50000 }),
      tx({ id: "b", type: "student_payment", amount: 6000 }),
      tx({ id: "c", type: "student_debt", amount: -2000 }),
      tx({ id: "d", type: "teacher_payment", amount: -18000 }),
      tx({ id: "e", type: "acompte", amount: -3000 }),
      tx({ id: "f", type: "expense", amount: -9500 }),
      tx({ id: "g", type: "withdraw", amount: -1500 }),
      tx({ id: "h", type: "horse_purchase", amount: -90000 }),
      tx({ id: "i", type: "horse_sale", amount: 120000 }),
      tx({ id: "j", type: "horse_expense", amount: -4000 }),
      tx({ id: "k", type: "horse_owner_payment", amount: 7000 }),
      tx({ id: "l", type: "other_debt_payment", amount: 2500 }),
    ];
    const check = cashBucketsReconcile(rows);
    expect(check.ok).toBe(true);
    expect(check.gap).toBe(0);
    expect(check.unknown).toEqual([]);
    expect(check.net).toBe(cashTotals(rows).net);

    const byId = new Map(cashBuckets(rows).map((b) => [b.id, b]));
    // Les cartes montrent un montant POSITIF ; le sens est dit par le seau.
    expect(byId.get("student_in")!.amount).toBe(6000);
    expect(byId.get("student_debt")!.amount).toBe(2000);
    expect(byId.get("teacher_out")!.amount).toBe(21000);
    expect(byId.get("expense_out")!.amount).toBe(9500);
    expect(byId.get("manual_in")!.amount).toBe(50000);
    expect(byId.get("manual_out")!.amount).toBe(1500);
    expect(byId.get("stable_in")!.amount).toBe(127000);
    expect(byId.get("stable_out")!.amount).toBe(94000);
    expect(byId.get("other_debt_in")!.amount).toBe(2500);
  });

  it("rendent les seaux vides aussi — une carte à zéro est une information", () => {
    const rows = cashBuckets([tx({ id: "a", type: "deposit", amount: 100 })]);
    expect(rows).toHaveLength(9);
    expect(rows.filter((r) => r.totals.count === 0)).toHaveLength(8);
  });

  it("signalent un type que les seaux ne couvrent pas", () => {
    const rogue = tx({ id: "x", type: "mystère" as CashTxType, amount: 1000 });
    const check = cashBucketsReconcile([rogue]);
    expect(check.ok).toBe(false);
    expect(check.gap).toBe(1000);
    expect(check.unknown).toHaveLength(1);
  });
});

describe("le solde après chaque mouvement", () => {
  const all: CashTransaction[] = [
    tx({ id: "t1", amount: 1000, date: "2026-03-01T09:00:00.000Z" }),
    tx({ id: "t2", type: "withdraw", amount: -400, date: "2026-03-02T09:00:00.000Z" }),
    tx({ id: "t3", type: "student_payment", amount: 250, date: "2026-03-03T09:00:00.000Z" }),
    tx({
      id: "t4",
      type: "expense",
      amount: -100,
      date: "2026-03-04T09:00:00.000Z",
      caisse: "secondary",
    }),
  ];

  it("cumule TOUT l'historique, pas seulement les lignes affichées", () => {
    // Le bogue : la colonne repartait de zéro sur le sous-ensemble filtré, si
    // bien que la même ligne affichait un « solde après » différent selon
    // l'onglet ouvert.
    const map = runningBalances(all);
    expect(map.get("t1")).toBe(1000);
    expect(map.get("t2")).toBe(600);
    expect(map.get("t3")).toBe(850);
    expect(map.get("t4")).toBe(750);
    expect(map.get("t3")).toBe(runningBalances(all).get("t3"));
  });

  it("se restreint à une caisse quand on le demande", () => {
    const secondary = runningBalances(all, "secondary");
    expect(secondary.get("t4")).toBe(-100);
    expect(secondary.has("t1")).toBe(false);
    expect(cashBalance(all, "secondary")).toBe(-100);
    // Un mouvement sans caisse appartient à la générale.
    expect(cashBalance(all, "general")).toBe(850);
    expect(cashBalance(all)).toBe(750);
  });

  it("ne saute pas quand deux mouvements partagent la seconde", () => {
    const same = [
      tx({ id: "b", amount: 100, date: "2026-03-01T09:00:00.000Z" }),
      tx({ id: "a", amount: 200, date: "2026-03-01T09:00:00.000Z" }),
    ];
    const once = runningBalances(same);
    const twice = runningBalances(same.slice().reverse());
    expect(once.get("a")).toBe(twice.get("a"));
    expect(once.get("b")).toBe(twice.get("b"));
    expect(once.get("b")).toBe(300);
  });
});

describe("les bornes de la période", () => {
  const now = new Date(2026, 2, 15, 14, 30); // 15 mars 2026, heure locale

  it("sont calculées une fois, sur l'horloge du poste", () => {
    expect(periodRange("today", undefined, undefined, now)).toEqual({
      from: "2026-03-15",
      to: "2026-03-15",
    });
    // « 7 derniers jours » compte aujourd'hui : 9 → 15 mars, soit sept jours.
    expect(periodRange("week", undefined, undefined, now)).toEqual({
      from: "2026-03-09",
      to: "2026-03-15",
    });
    expect(periodRange("month", undefined, undefined, now)).toEqual({
      from: "2026-03-01",
      to: "2026-03-15",
    });
    expect(periodRange("year", undefined, undefined, now)).toEqual({
      from: "2026-01-01",
      to: "2026-03-15",
    });
    expect(periodRange("all", undefined, undefined, now).from).toBe("0000-01-01");
  });

  it("remet des bornes saisies à l'envers dans l'ordre", () => {
    expect(periodRange("custom", "2026-03-20", "2026-03-01", now)).toEqual({
      from: "2026-03-01",
      to: "2026-03-20",
    });
  });

  it("date le jour sur l'horloge locale, jamais en UTC", () => {
    // 23 h 30 heure locale : en UTC, ce serait déjà le lendemain selon le
    // fuseau — et l'encaissement du soir changerait de journée.
    expect(localDay(new Date(2026, 2, 15, 23, 30))).toBe("2026-03-15");
  });
});

describe("la recherche dans le journal", () => {
  it("porte sur le libellé affiché, pas sur le code du type", () => {
    const row = tx({ id: "a", type: "student_payment", amount: 6000, description: "Solde M2" });
    const text = cashSearchText(row, [], "Yacine Amrani · Carte 2");
    expect(text).toContain("chevalier"); // « Paiement d'un chevalier »
    expect(text).toContain("yacine amrani");
    expect(text).toContain("caisse générale");
  });

  it("trouve un mouvement par sa rubrique", () => {
    const row = tx({ id: "a", type: "withdraw", amount: -500, categoryId: "ccat-1" });
    const text = cashSearchText(row, [{ id: "ccat-1", name: "Équipement" }]);
    expect(text).toContain("équipement");
  });
});

// ===========================================================================
//  LES DÉPENSES ET LEUR SORTIE DE CAISSE
// ===========================================================================

describe("une dépense et sa sortie de caisse", () => {
  beforeEach(() => {
    useData.setState(buildSeed());
  });

  it("écrit les deux lignes, appariées, à la date de la DÉPENSE", async () => {
    const db = useData.getState();
    const res = await db.saveExpense({
      name: "Fers à cheval",
      amount: 7500,
      date: "2026-02-10",
      categoryId: "cat-3",
    });
    expect(res.ok).toBe(true);

    const after = useData.getState();
    const exp = after.expenses.find((e) => e.id === res.id)!;
    expect(exp.amount).toBe(7500);
    expect(exp.categoryId).toBe("cat-3");

    const row = after.cash.find((c) => c.id === expenseCashId(res.id!))!;
    expect(row).toBeTruthy();
    expect(row.type).toBe("expense");
    expect(row.amount).toBe(-7500);
    // Le bogue : la ligne de caisse était datée du jour de la SAISIE, donc une
    // facture antidatée pesait sur le mauvais mois.
    expect(row.date.slice(0, 10)).toBe("2026-02-10");
    expect(row.description).toContain("Fers à cheval");
    expect(row.description).toContain("Fournitures");
  });

  it("corrige le mouvement existant au lieu d'en ajouter un second", async () => {
    const created = await useData.getState().saveExpense({
      name: "Fers à cheval",
      amount: 7500,
      date: "2026-02-10",
    });
    const before = useData.getState().cash.length;

    await useData.getState().saveExpense({
      id: created.id,
      name: "Fers à cheval (lot de 20)",
      amount: 9000,
      date: "2026-02-12",
    });

    const after = useData.getState();
    expect(after.cash).toHaveLength(before); // aucune ligne de plus
    expect(after.expenses.filter((e) => e.id === created.id)).toHaveLength(1);
    const row = after.cash.find((c) => c.id === expenseCashId(created.id!))!;
    expect(row.amount).toBe(-9000);
    expect(row.date.slice(0, 10)).toBe("2026-02-12");
    expect(row.description).toContain("lot de 20");
  });

  it("n'écrit aucune sortie tant que la dépense n'est pas chiffrée", async () => {
    const created = await useData.getState().saveExpense({
      name: "Facture vétérinaire à venir",
      amount: 0,
      date: "2026-02-14",
    });
    expect(
      useData.getState().cash.find((c) => c.id === expenseCashId(created.id!)),
    ).toBeUndefined();

    // Chiffrée plus tard, elle sort de la caisse d'elle-même…
    await useData.getState().saveExpense({
      id: created.id,
      name: "Facture vétérinaire",
      amount: 4200,
      date: "2026-02-14",
    });
    expect(useData.getState().cash.find((c) => c.id === expenseCashId(created.id!))?.amount).toBe(
      -4200,
    );

    // … et ramenée à zéro, la sortie est reprise.
    await useData.getState().saveExpense({
      id: created.id,
      name: "Facture vétérinaire",
      amount: 0,
      date: "2026-02-14",
    });
    expect(
      useData.getState().cash.find((c) => c.id === expenseCashId(created.id!)),
    ).toBeUndefined();
  });

  it("emporte sa sortie de caisse quand on l'efface", async () => {
    const created = await useData.getState().saveExpense({
      name: "Fers à cheval",
      amount: 7500,
      date: "2026-02-10",
    });
    const res = await useData.getState().deleteExpense(created.id!);
    expect(res.ok).toBe(true);
    const after = useData.getState();
    expect(after.expenses.find((e) => e.id === created.id)).toBeUndefined();
    expect(after.cash.find((c) => c.id === expenseCashId(created.id!))).toBeUndefined();
  });

  it("efface la dépense quand c'est la ligne de caisse qu'on supprime", async () => {
    const created = await useData.getState().saveExpense({
      name: "Fers à cheval",
      amount: 7500,
      date: "2026-02-10",
    });
    await useData.getState().deleteCashTransaction(expenseCashId(created.id!));
    const after = useData.getState();
    expect(after.expenses.find((e) => e.id === created.id)).toBeUndefined();
    expect(after.cash.find((c) => c.id === expenseCashId(created.id!))).toBeUndefined();
  });

  it("n'attribue jamais la même sortie à deux dépenses", () => {
    // Le bogue : trois factures d'eau de 3 400 DA pointaient TOUTES la sortie
    // de septembre, parce que le rapprochement ne consommait rien. Une dépense
    // de décembre annonçait alors un mouvement de septembre.
    const expenses: Expense[] = [
      { id: "e1", name: "Facture d'eau", amount: 3400, date: "2026-09-14" },
      { id: "e2", name: "Facture d'eau", amount: 3400, date: "2026-10-14" },
      { id: "e3", name: "Facture d'eau", amount: 3400, date: "2026-12-01" },
    ];
    const rows: CashTransaction[] = [
      tx({ id: "x1", type: "expense", amount: -3400, date: "2026-09-14T10:00:00.000Z", description: "Dépense : Facture d'eau" }),
      tx({ id: "x2", type: "expense", amount: -3400, date: "2026-10-14T10:00:00.000Z", description: "Dépense : Facture d'eau" }),
      tx({ id: "x3", type: "expense", amount: -3400, date: "2026-12-01T10:00:00.000Z", description: "Dépense : Facture d'eau" }),
    ];
    const pairs = pairExpenseCash(expenses, rows);
    expect(pairs.get("e1")!.id).toBe("x1");
    expect(pairs.get("e2")!.id).toBe("x2");
    expect(pairs.get("e3")!.id).toBe("x3");
    expect(new Set([...pairs.values()].map((r) => r.id)).size).toBe(3);
  });

  it("rattache une dépense antidatée à la sortie la plus proche, une seule fois", () => {
    const expenses: Expense[] = [
      { id: "e1", name: "Fourrage", amount: 5000, date: "2026-03-01" },
      { id: "e2", name: "Fourrage", amount: 5000, date: "2026-07-01" },
    ];
    const rows: CashTransaction[] = [
      tx({ id: "x-far", type: "expense", amount: -5000, date: "2026-07-03T09:00:00.000Z", description: "Dépense : Fourrage" }),
      tx({ id: "x-near", type: "expense", amount: -5000, date: "2026-03-04T09:00:00.000Z", description: "Dépense : Fourrage" }),
    ];
    const pairs = pairExpenseCash(expenses, rows);
    expect(pairs.get("e1")!.id).toBe("x-near");
    expect(pairs.get("e2")!.id).toBe("x-far");
  });

  it("préfère toujours l'identifiant dérivé au rapprochement", () => {
    const expenses: Expense[] = [
      { id: "e1", name: "Fourrage", amount: 5000, date: "2026-03-01" },
    ];
    const rows: CashTransaction[] = [
      tx({ id: "leurre", type: "expense", amount: -5000, date: "2026-03-01T09:00:00.000Z", description: "Dépense : Fourrage" }),
      tx({ id: expenseCashId("e1"), type: "expense", amount: -5000, date: "2026-03-01T11:00:00.000Z", description: "Dépense : Fourrage" }),
    ];
    expect(pairExpenseCash(expenses, rows).get("e1")!.id).toBe(expenseCashId("e1"));
    expect(cashRowForExpense(expenses[0], rows).id).toBe(expenseCashId("e1"));
  });

  it("retrouve l'appariement des dépenses écrites avant le lien", () => {
    // L'historique : une ligne de caisse à l'identifiant aléatoire, que seul le
    // rapprochement montant + libellé peut rattacher.
    const db = useData.getState();
    const legacy = db.expenses.find((e) => e.id === "exp-1")!;
    const row = cashRowForExpense(legacy, db.cash);
    expect(row?.id).toBe("csh-5");
    expect(expenseForCashRow(row!, db.expenses)?.id).toBe("exp-1");
  });
});

describe("les catégories de dépense", () => {
  beforeEach(() => {
    useData.setState(buildSeed());
  });

  it("se renomment, et la caisse suit le nouveau nom", async () => {
    const created = await useData.getState().saveExpense({
      name: "Ramettes",
      amount: 3200,
      date: "2026-02-10",
      categoryId: "cat-3",
    });
    const res = await useData.getState().renameExpenseCategory("cat-3", "Papeterie");
    expect(res.ok).toBe(true);
    const after = useData.getState();
    expect(after.categories.find((c) => c.id === "cat-3")?.name).toBe("Papeterie");
    expect(after.cash.find((c) => c.id === expenseCashId(created.id!))?.description).toContain(
      "Papeterie",
    );
  });

  it("refusent un nom vide ou déjà pris", async () => {
    expect(await useData.getState().renameExpenseCategory("cat-3", "  ")).toMatchObject({
      ok: false,
      reason: "empty",
    });
    expect(await useData.getState().renameExpenseCategory("cat-3", "loyer")).toMatchObject({
      ok: false,
      reason: "duplicate",
    });
  });

  it("ne se suppriment pas en silence quand des dépenses les portent", async () => {
    const res = await useData.getState().deleteExpenseCategory("cat-1");
    expect(res).toMatchObject({ ok: false, reason: "in_use" });
    expect(useData.getState().categories.find((c) => c.id === "cat-1")).toBeTruthy();
  });

  it("se suppriment en déclassant leurs dépenses", async () => {
    const res = await useData.getState().deleteExpenseCategory("cat-1", "unclassify");
    expect(res).toMatchObject({ ok: true, moved: 1 });
    const after = useData.getState();
    expect(after.categories.find((c) => c.id === "cat-1")).toBeUndefined();
    // Le bogue : la clé morte restait sur la dépense, et la réplication
    // suivante la réécrivait sur une catégorie qui n'existe plus.
    const exp = after.expenses.find((e) => e.id === "exp-1")!;
    expect(exp.categoryId).toBeUndefined();
    expect("categoryId" in exp).toBe(false);
  });

  it("se suppriment en reversant leurs dépenses sur une autre", async () => {
    const res = await useData.getState().deleteExpenseCategory("cat-1", "cat-3");
    expect(res).toMatchObject({ ok: true, moved: 1 });
    const after = useData.getState();
    expect(after.expenses.find((e) => e.id === "exp-1")?.categoryId).toBe("cat-3");
  });

  it("rendent le total de chaque catégorie, vides comprises", () => {
    const db = useData.getState();
    const rows = expensesByCategory(db.expenses, db.categories);
    expect(rows.map((r) => r.name)).toContain("Loyer");
    expect(rows.find((r) => r.id === "cat-1")!.total).toBe(60000);
    expect(rows.find((r) => r.id === "cat-1")!.count).toBe(1);
    // Le total de toutes les catégories vaut le total des dépenses.
    const sum = rows.reduce((n, r) => n + r.total, 0);
    expect(sum).toBe(db.expenses.reduce((n, e) => n + e.amount, 0));
  });

  it("rangent les dépenses sans catégorie sous « Non classée », en dernier", async () => {
    await useData.getState().saveExpense({ name: "Divers", amount: 500, date: "2026-02-10" });
    const db = useData.getState();
    const rows = expensesByCategory(db.expenses, db.categories);
    expect(rows[rows.length - 1].id).toBe("");
    expect(rows[rows.length - 1].total).toBe(500);
  });
});
