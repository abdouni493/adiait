import { describe, it, expect, beforeEach } from "vitest";
import { useData } from "@/lib/store/data";
import { buildSeed } from "@/tests/fixtures/seed";
import { chargeRemaining } from "@/lib/helpers";
import {
  cashRowForPayment,
  cashSearchText,
  matchesCashSearch,
  paymentIdOfCashRow,
  phoneSearchForms,
  studentPaymentCashId,
} from "@/lib/cash";

/**
 * L'ENGAGEMENT RÉGLÉ DEPUIS LA FICHE DOIT ARRIVER EN CAISSE — ET S'Y RETROUVER.
 *
 * Le cas d'origine : on modifiait la fiche d'un chevalier déjà inscrit, on
 * tapait ce qu'il avait versé pour l'engagement, on enregistrait… et rien
 * n'apparaissait en caisse, ni dans la recherche. Le créneau n'avait aucun
 * frais d'engagement porté : le versement n'avait rien à régler et se perdait
 * sans un mot.
 */

const SUB = "sub-1";
const STU = "stu-1";
const db = () => useData.getState();

function board(fee = 3000) {
  const seed = buildSeed();
  seed.subscriptions.find((s) => s.id === SUB)!.engagementFee = fee;
  seed.payments = [];
  seed.studentCharges = [];
  seed.cash = [];
  seed.students = seed.students.map((st) =>
    st.id === STU
      ? {
          ...st,
          firstName: "الياس",
          lastName: "اداود",
          phone: "0770937030",
          isFree: false,
          studentCase: "normal" as const,
          subscriptionIds: [SUB],
          subscriptionDates: { [SUB]: { subscribedAt: "2026-01-01", startDate: "2026-01-01" } },
        }
      : st,
  );
  useData.setState(seed);
}

const engagementOf = () =>
  db().studentCharges.find((c) => c.studentId === STU && c.origin === "engagement" && c.subscriptionId === SUB);

beforeEach(() => board());

describe("l'engagement d'un créneau déjà suivi", () => {
  it("se porte au compte puis se règle : la caisse reçoit une ligne LIÉE au versement", async () => {
    // Ce que fait désormais la fiche modifiée : porter l'engagement manquant…
    const applied = await db().applyEngagementCharges(STU, [SUB], "2026-03-10");
    expect(applied.written).toBe(1);
    const charge = engagementOf()!;
    expect(charge.amount).toBe(3000);

    // … puis encaisser ce que la famille a versé.
    const res = await db().payStudentCharges({
      studentId: STU,
      lines: [{ chargeId: charge.id, amount: 2000 }],
      date: "2026-03-10",
    });
    expect(res.ok).toBe(true);
    const paymentId = res.paymentIds![0];

    const row = db().cash.find((c) => c.id === studentPaymentCashId(paymentId));
    expect(row).toBeDefined();
    expect(row!.type).toBe("student_payment");
    expect(row!.amount).toBe(2000);
    expect(paymentIdOfCashRow(row!.id)).toBe(paymentId);
    expect(row!.description).toContain("Engagement");
    expect(row!.description).toContain("الياس");

    const payment = db().payments.find((p) => p.id === paymentId)!;
    expect(cashRowForPayment(payment, db().cash)?.id).toBe(row!.id);
    expect(chargeRemaining(engagementOf()!)).toBe(1000);
  });

  it("un engagement réduit porte le montant choisi, jamais plus que le tarif", async () => {
    await db().applyEngagementCharges(STU, [SUB], "2026-03-10", { [SUB]: 1500 });
    expect(engagementOf()!.amount).toBe(1500);
  });

  it("désactivé, il est RETENU : une réinscription ne le fait pas réapparaître", async () => {
    await db().applyEngagementCharges(STU, [SUB], "2026-03-10", { [SUB]: null });
    expect(engagementOf()).toBeUndefined();
    expect(db().students.find((s) => s.id === STU)!.subscriptionDates![SUB].engagementWaived).toBe(true);

    await db().subscribeStudent({ studentId: STU, subscriptionId: SUB, date: "2026-04-01" });
    expect(engagementOf()).toBeUndefined();
  });

  it("un montant explicite RÉACTIVE un engagement désactivé", async () => {
    await db().applyEngagementCharges(STU, [SUB], "2026-03-10", { [SUB]: null });
    await db().applyEngagementCharges(STU, [SUB], "2026-03-11", { [SUB]: 3000 });
    expect(engagementOf()!.amount).toBe(3000);
    expect(db().students.find((s) => s.id === STU)!.subscriptionDates![SUB].engagementWaived).toBeUndefined();
  });

  it("effacer la ligne de caisse rend au frais ce qui y avait été versé", async () => {
    await db().applyEngagementCharges(STU, [SUB], "2026-03-10");
    const charge = engagementOf()!;
    const res = await db().payStudentCharges({
      studentId: STU,
      lines: [{ chargeId: charge.id, amount: 3000 }],
      date: "2026-03-10",
    });
    const paymentId = res.paymentIds![0];
    expect(engagementOf()!.paid).toBe(true);

    const del = await db().deleteCashTransaction(studentPaymentCashId(paymentId));
    expect(del.ok).toBe(true);
    expect(db().cash.some((c) => c.id === studentPaymentCashId(paymentId))).toBe(false);
    expect(db().payments.some((p) => p.id === paymentId)).toBe(false);
    expect(engagementOf()!.paidAmount).toBe(0);
    expect(engagementOf()!.paid).toBe(false);
  });
});

describe("la recherche en caisse", () => {
  const row = {
    id: "csh-pay-x",
    type: "student_payment" as const,
    amount: 2000,
    date: "2026-03-10T10:00:00.000Z",
    description: "Frais « Engagement » (Groupe A) — إلياس اداود",
  };
  const hay = `${cashSearchText(row as never, [], "")} ${phoneSearchForms("0770937030").join(" ")}`;

  it("trouve un nom arabe quelle que soit l'écriture de l'alif et l'ordre des mots", () => {
    expect(matchesCashSearch(hay, "الياس")).toBe(true);
    expect(matchesCashSearch(hay, "اداود الياس")).toBe(true);
    expect(matchesCashSearch(hay, "engagement الياس")).toBe(true);
    expect(matchesCashSearch(hay, "يوسف")).toBe(false);
  });

  it("trouve un téléphone sous toutes ses formes", () => {
    expect(matchesCashSearch(hay, "0770937030")).toBe(true);
    expect(matchesCashSearch(hay, "+213770937030")).toBe(true);
    expect(matchesCashSearch(hay, "٠٧٧٠٩٣٧٠٣٠")).toBe(true);
    expect(phoneSearchForms("0770 93 70 30")).toContain("0770937030");
  });

  it("une requête vide laisse tout passer", () => {
    expect(matchesCashSearch(hay, "  ")).toBe(true);
  });
});
