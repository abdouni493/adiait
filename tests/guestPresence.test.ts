import { describe, it, expect, beforeEach } from "vitest";
import { useData } from "@/lib/store/data";
import { buildSeed } from "@/tests/fixtures/seed";
import { soldFor, todayIso } from "@/lib/helpers";

/**
 * L'INVITÉ D'UNE SÉANCE — pointé sur un groupe qui n'est pas le sien, et sans
 * y être inscrit.
 *
 * La réception le cherche, le choisit, et sa séance est écrite sur CE groupe :
 *
 *  - son emploi du temps n'est pas touché (`subscriptionIds` inchangé), donc la
 *    feuille de la séance suivante repart sans lui ;
 *  - la séance se facture comme pour n'importe quel chevalier : son solde sur
 *    ce groupe porte le prix, et le guichet l'encaisse sur sa ligne ;
 *  - l'entraîneur qui l'a reçu touche sa part ;
 *  - retirer le pointage rend l'argent, au dinar près.
 *
 * Sans `guest`, le pointage hors de SON groupe reste refusé : c'est ce qui
 * empêche un badge de pointer n'importe où.
 */

/** stu-2 suit sub-4 (ses-4) ; il n'est inscrit ni sur sub-1 ni sur ses-1. */
const GUEST = "stu-2";
const SES = "ses-1";
const SUB = "sub-1";

function reset() {
  const db = buildSeed();
  db.attendance = [];
  db.unpaidTeacher = [];
  useData.setState(db);
}

describe("invité sur une séance", () => {
  beforeEach(reset);

  it("refuse le pointage hors de son groupe quand il n'est pas invité", async () => {
    const res = await useData.getState().setPresence({
      studentId: GUEST,
      sessionId: SES,
      date: todayIso(),
      status: "present",
    });
    expect(res.ok).toBe(false);
    expect(res.messageKey).toBe("scan.wrongGroup");
    expect(useData.getState().attendance).toHaveLength(0);
  });

  it("écrit la présence de l'invité sans l'inscrire, et la facture", async () => {
    const date = todayIso();
    const res = await useData.getState().setPresence({
      studentId: GUEST,
      sessionId: SES,
      date,
      status: "present",
      guest: true,
    });
    expect(res.ok).toBe(true);
    // Le prix d'une séance de ce groupe — le sien, pas celui de son groupe.
    expect(res.charged).toBe(600);

    const db = useData.getState();
    // La séance est bien enregistrée sur CETTE séance-là.
    const rows = db.attendance.filter((a) => a.studentId === GUEST && a.sessionId === SES);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("present");
    expect(rows[0].amountDeducted).toBe(600);
    // Elle dit qu'elle n'a pas été pointée dans son groupe.
    expect(rows[0].substituteGroup).toBe(true);

    // IL N'EST PAS INSCRIT : son emploi du temps n'a pas bougé.
    const student = db.students.find((s) => s.id === GUEST)!;
    expect(student.subscriptionIds).not.toContain(SUB);

    // Mais son registre sur ce groupe existe, et il porte la séance.
    expect(soldFor(db, GUEST, SUB)).toBe(-600);

    // L'entraîneur qui l'a reçu est dû.
    const due = db.unpaidTeacher.filter((u) => u.studentId === GUEST && u.sessionId === SES);
    expect(due).toHaveLength(1);
    expect(due[0].amount).toBeGreaterThan(0);
  });

  it("retirer le pointage de l'invité lui rend ce qu'il avait pris", async () => {
    const date = todayIso();
    await useData.getState().setPresence({
      studentId: GUEST,
      sessionId: SES,
      date,
      status: "present",
      guest: true,
    });
    const res = await useData.getState().setPresence({
      studentId: GUEST,
      sessionId: SES,
      date,
      status: null,
    });
    expect(res.ok).toBe(true);
    expect(res.refunded).toBe(600);

    const db = useData.getState();
    expect(db.attendance.filter((a) => a.studentId === GUEST && a.sessionId === SES)).toHaveLength(0);
    expect(soldFor(db, GUEST, SUB)).toBe(0);
    expect(db.unpaidTeacher.filter((u) => u.studentId === GUEST && u.sessionId === SES)).toHaveLength(0);
  });

  it("un encaissement ordinaire, lui, inscrit bien sur le groupe", async () => {
    // La règle ne change pas pour les autres : payer un emploi du temps y
    // inscrit — seul l'invité en est dispensé, et seulement s'il le demande.
    const pay = await useData
      .getState()
      .addSold({ studentId: GUEST, subscriptionId: SUB, amount: 600 });
    expect(pay.ok).toBe(true);
    expect(
      useData.getState().students.find((s) => s.id === GUEST)!.subscriptionIds,
    ).toContain(SUB);
  });

  it("l'encaissement sur sa ligne solde la séance de l'invité", async () => {
    const date = todayIso();
    await useData.getState().setPresence({
      studentId: GUEST,
      sessionId: SES,
      date,
      status: "present",
      guest: true,
    });
    const pay = await useData
      .getState()
      .addSold({
        studentId: GUEST,
        subscriptionId: SUB,
        amount: 600,
        withoutSubscribing: true,
      });
    expect(pay.ok).toBe(true);
    expect(soldFor(useData.getState(), GUEST, SUB)).toBe(0);
    // Toujours pas inscrit : encaisser la séance d'un invité ne l'ajoute pas
    // au groupe (c'est tout le sens de `withoutSubscribing`).
    expect(
      useData.getState().students.find((s) => s.id === GUEST)!.subscriptionIds,
    ).not.toContain(SUB);
  });
});
