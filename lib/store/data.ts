"use client";

import { create } from "zustand";
import { emptyDatabase, loadDatabase, loadSchool } from "@/lib/supabase/db";
import {
  carteShort,
  caseReductionCut,
  consumesSeance,
  currentCycleCode,
  cycleSizeOf,
  groupSeanceTotals,
  independentTotals,
  isFreeSub,
  isSchoolOnlySub,
  joinPointFor,
  netPriceFor,
  sessionSlotsOn,
  sessionTimesOn,
  soldFor,
  studentDebtSummary,
  studentHasDebt,
  studentListPrice,
  subscriptionTitleOf,
  todayIso,
} from "@/lib/helpers";
import { money, positiveMoney, formatDA } from "@/lib/utils";
import { carriesCartes, carteLayout, nextSessionDay, sessionSeances } from "@/lib/cartes";
import {
  cashRowForExpense,
  cashRowForPayment,
  expenseCashDescription,
  expenseCashId,
  expenseForCashRow,
  paymentIdOfCashRow,
  studentPaymentCashId,
} from "@/lib/cash";
import type {
  AbsencePenalty,
  AccountRequest,
  AccountRequestSource,
  Announcement,
  AttendanceRecord,
  AttendanceStatus,
  CaisseKind,
  CashCategory,
  CashTransaction,
  ClassCategory,
  Coursework,
  Day,
  DiscountType,
  Enrollment,
  Expense,
  ExpenseCategory,
  Formation,
  FormationEnrollment,
  FormationKind,
  FreePeriod,
  FreePeriodStat,
  Group,
  GroupSeance,
  Horse,
  HorseExpense,
  HorseExpenseCategory,
  HorseOwnerPayment,
  HorseSale,
  HorseSalePayment,
  IndependentSession,
  Module,
  ModuleAbsenceRule,
  Notification,
  OtherDebt,
  OtherDebtPayment,
  Parent,
  Payment,
  PaymentSource,
  ReceptionStaff,
  Salle,
  School,
  ScheduleSession,
  SchoolClass,
  PeriodTemplate,
  ProgramCategory,
  EmploiCarte,
  Student,
  StudentCharge,
  StudentCredential,
  Subscription,
  SubscriptionDiscount,
  SubscriptionPlan,
  Teacher,
  TeacherAbsence,
  TeacherAcompte,
  TeacherChildCharge,
  TeacherChildDebt,
  TeacherExpense,
  TeacherPayment,
  TeacherPaymentArrear,
  TeacherPayBoard,
  TeacherPaymentDeduction,
  TeacherPaymentMonth,
  UnpaidTeacherSession,
  WorkerAbsence,
  WorkerAcompte,
  WorkerJobRole,
  WorkerPayment,
  WorkerShift,
} from "@/lib/types";

export interface Database {
  school: School;
  /** optional kindergarten class categories */
  classCategories: ClassCategory[];
  modules: Module[];
  groups: Group[];
  salles: Salle[];
  classes: SchoolClass[];
  teachers: Teacher[];
  teacherPayments: TeacherPayment[];
  reception: ReceptionStaff[];
  /** les métiers que le club a nommés elle-même (réception, chauffeur, …) */
  workerRoles: WorkerJobRole[];
  workerShifts: WorkerShift[];
  /** les avances sur salaire versées aux travailleurs */
  workerAcomptes: WorkerAcompte[];
  /** les absences retenues sur la paie des travailleurs */
  workerAbsences: WorkerAbsence[];
  /** les règlements versés aux travailleurs */
  workerPayments: WorkerPayment[];
  sessions: ScheduleSession[];
  /**
   * LES MODÈLES DE PÉRIODE — deux dates qu'on a nommées pour ne pas les
   * retaper. Ils ne commandent rien : ni carte, ni pointage, ni emploi du
   * temps. Les effacer n'efface aucune donnée.
   */
  periodTemplates: PeriodTemplate[];
  /**
   * LES CARTES DE CHAQUE EMPLOI DU TEMPS — une ligne par pack de séances.
   * Elles naissent, vivent et se ferment TOUTES SEULES : la première avec le
   * tarif du créneau, la suivante le jour où la précédente a donné sa dernière
   * séance. Elles ne dépendent de rien d'autre que de leur emploi du temps.
   */
  emploiCartes: EmploiCarte[];
  subscriptions: Subscription[];
  freePeriods: FreePeriod[];
  students: Student[];
  studentCredentials: StudentCredential[];
  moduleAbsenceRules: ModuleAbsenceRule[];
  /** séance-counted inscriptions (student × subscription) */
  enrollments: Enrollment[];
  /** séance purchases and debt settlements */
  payments: Payment[];
  /**
   * LES FRAIS PORTÉS AU COMPTE DES CHEVALIERS — tout ce qu'un chevalier doit au club
   * SANS que ce soit de la cotisation : un livre, une tenue, une sortie, ou la
   * dette que le club a avancée de sa caisse pour débloquer la part d'un
   * entraîneur. Ils s'affichent en alerte partout où le chevalier apparaît et se
   * règlent en une ou plusieurs fois.
   */
  studentCharges: StudentCharge[];
  attendance: AttendanceRecord[];
  absencePenalties: AbsencePenalty[];
  unpaidTeacher: UnpaidTeacherSession[];
  acomptes: TeacherAcompte[];
  /** costs the school carries for a teacher, deducted from his next settlement */
  teacherExpenses: TeacherExpense[];
  /** cotisations d'enfants créditées d'avance et portées sur le salaire du père */
  teacherChildDebts: TeacherChildDebt[];
  absences: TeacherAbsence[];
  announcements: Announcement[];
  categories: ExpenseCategory[];
  expenses: Expense[];
  cash: CashTransaction[];
  cashCategories: CashCategory[];
  parents: Parent[];
  notifications: Notification[];
  coursework: Coursework[];
  independent: IndependentSession[];
  /** séances libres vendues à un GROUPE de chevaliers, sans nommer personne */
  groupSeances: GroupSeance[];
  /** LES NATURES DE PROGRAMME de groupe : randonnée, stage, compétition… */
  programCategories: ProgramCategory[];
  /**
   * LES DEMANDES DE COMPTE VENUES DE LA PAGE DE CONNEXION — un chevalier ou un
   * parent qui s'est inscrit lui-même et attend que l'intendance le rattache à
   * une fiche. Depuis la vitrine, elles portent en plus la formation d'où elles
   * sont parties (`source: "website"`).
   */
  accountRequests: AccountRequest[];
  /** LES FORMATIONS ET LES ÉVÈNEMENTS publiés sur le site du club. */
  formations: Formation[];
  /** QUI EST INSCRIT SUR QUOI — et le frais que l'inscription a porté. */
  formationEnrollments: FormationEnrollment[];

  // — L'ÉCURIE —
  /** LES CHEVAUX : ceux qu'on a achetés, ceux du club, ceux en pension. */
  horses: Horse[];
  /** LES VENTES de chevaux, au comptant ou à crédit. */
  horseSales: HorseSale[];
  /** LES VERSEMENTS qui règlent une vente à crédit. */
  horseSalePayments: HorseSalePayment[];
  /** LES RUBRIQUES de dépenses de l'écurie (vétérinaire, fourrage…). */
  horseExpenseCategories: HorseExpenseCategory[];
  /** CE QUE CHAQUE CHEVAL COÛTE — sur la caisse, ou au compte du propriétaire. */
  horseExpenses: HorseExpense[];
  /** CE QUE LES PROPRIÉTAIRES ONT VERSÉ sur les dépenses de leurs chevaux. */
  horseOwnerPayments: HorseOwnerPayment[];

  // — LES AUTRES DETTES —
  /** Ce que quelqu'un doit au club sans que ce soit une cotisation. */
  otherDebts: OtherDebt[];
  /** Les versements qui les descendent. */
  otherDebtPayments: OtherDebtPayment[];
}

// =============================================================================
//  QUI TRAVAILLE EN CE MOMENT — la signature posée sur chaque opération
// =============================================================================

/**
 * Le compte connecté, retenu ici plutôt que lu depuis `useSession` : les
 * actions du magasin sont des fonctions ordinaires, pas des composants, et
 * doivent pouvoir signer une ligne SANS attendre un rendu React.
 *
 * `SessionProvider` le pose à la connexion et l'efface à la déconnexion.
 */
export interface Actor {
  id: string;
  name: string;
  role: string;
}

let currentActor: Actor | null = null;

/** Appelé par `SessionProvider` — jamais par un écran. */
export function setCurrentActor(actor: Actor | null): void {
  currentActor = actor;
}

export function getCurrentActor(): Actor | null {
  return currentActor;
}

/** La signature à recopier sur une ligne qu'on vient de créer. */
export function authorStamp(): {
  createdBy?: string;
  createdByName?: string;
  createdByRole?: string;
} {
  if (!currentActor) return {};
  return {
    createdBy: currentActor.id,
    createdByName: currentActor.name,
    createdByRole: currentActor.role,
  };
}

/**
 * Signe une ligne sans jamais écraser une signature déjà posée : une ligne
 * relue puis réécrite garde SON auteur, pas celui qui l'a touchée ensuite.
 */
export function signed<T extends object>(item: T): T {
  const has = (item as Record<string, unknown>).createdBy;
  return has ? item : ({ ...authorStamp(), ...item } as T);
}

/** Les identifiants sont fabriqués ICI, avant tout aller-retour : un écran doit
 *  pouvoir créer une ligne et la relier à une autre sans attendre le réseau.
 *  C'est pourquoi les colonnes `id` sont en `text` et non en `uuid` — un compte
 *  apporte le sien (celui d'`auth.users`), une fiche créée sans compte porte
 *  celui-ci. Le préfixe est gardé pour que les ~100 appels `uid("stu")` se
 *  lisent comme avant. */
export function uid(prefix?: string): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix ?? "id"}-${Date.now().toString(36)}-${rand}`;
}

// =============================================================================
// Les dates et les heures — l'application travaille sur l'horloge du poste, et
// range partout des CHAÎNES ("2026-08-28", "14:30"). Le schéma les stocke en
// `text` pour qu'elles reviennent à l'octet près : une colonne `timestamptz`
// les reformaterait, et la réplication croirait à une modification à chaque
// lecture.
// =============================================================================

const JS_DAYS: Day[] = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

/** "HH:mm" -> minutes since midnight. */
function timeToMinutes(t?: string): number {
  if (!t) return 0;
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function minutesToTime(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Local YYYY-MM-DD of a Date (or of an ISO string). */
function dateKey(value: Date | string): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return d.toLocaleDateString("fr-CA");
}

function dayOf(d: Date): Day {
  return JS_DAYS[d.getDay()];
}

/** The weekday a YYYY-MM-DD key falls on. Parsed at midday so a timezone shift
 *  can never push the date onto the day before. */
function dayOfKey(key: string): Day {
  return dayOf(new Date(`${key}T12:00:00`));
}

/** When an emploi du temps starts on a GIVEN date — its hours may differ from
 *  one weekday to the next, and the day may hold more than one séance. */
function startTimeOnDate(session: ScheduleSession, date: string, slot = 0): string {
  return sessionTimesOn(session, dayOfKey(date), slot).startTime;
}

/**
 * LA SÉANCE QU'UNE HEURE DÉSIGNE, dans une journée qui en tient plusieurs.
 *
 * Le badge se présente à 17h05 : c'est la séance du soir qu'il pointe, pas
 * celle du matin déjà terminée. On rend le rang de la séance en cours, sinon
 * celui de la prochaine à s'ouvrir, sinon la dernière de la journée.
 */
function slotAtMinutes(session: ScheduleSession, day: Day, nowMin: number, margin = 0): number {
  const slots = sessionSlotsOn(session, day);
  for (let i = 0; i < slots.length; i++) {
    const start = timeToMinutes(slots[i].startTime);
    const end = timeToMinutes(slots[i].endTime);
    if (nowMin >= start - margin && nowMin <= end) return i;
  }
  const next = slots.findIndex((t) => timeToMinutes(t.startTime) - margin > nowMin);
  return next >= 0 ? next : Math.max(0, slots.length - 1);
}

function minutesOf(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

/** Adds `n` days to a YYYY-MM-DD key. */
function addDays(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d + n);
  return date.toLocaleDateString("fr-CA");
}

/**
 * L'HORODATAGE D'UN MOUVEMENT SAISI POUR UN AUTRE JOUR.
 *
 * La réception encaisse parfois pour la veille. Le jour choisi doit alors être
 * celui du versement, du reçu et de la caisse — mais l'HEURE reste celle de la
 * saisie, sinon deux règlements du même jour se retrouveraient à la même
 * seconde et l'historique ne saurait plus lequel est venu en premier.
 *
 * Sans date, c'est maintenant : le comportement de toujours.
 *
 * `keepTimeFrom` sert à la CORRECTION d'un mouvement : on y passe son
 * horodatage d'origine, et seul le JOUR change. Sans cela, corriger une faute
 * de frappe sur un libellé déplaçait la ligne à l'heure de la correction, et
 * elle changeait de place dans le journal — donc de solde cumulé.
 */
function isoOn(date?: string, keepTimeFrom?: string): string {
  const now = new Date().toISOString();
  const time =
    keepTimeFrom && keepTimeFrom.length > 11 ? keepTimeFrom.substring(11) : now.substring(11);
  if (!date) return keepTimeFrom || now;
  return date.length === 10 ? `${date}T${time}` : new Date(date).toISOString();
}

/** Whole days between two YYYY-MM-DD keys (b - a). */
function diffDays(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round(
    (new Date(by, bm - 1, bd).getTime() - new Date(ay, am - 1, ad).getTime()) / 86400000,
  );
}

function maxKey(...keys: Array<string | undefined>): string {
  return keys.filter(Boolean).sort().slice(-1)[0] as string;
}

function frDate(key: string): string {
  const [y, m, d] = key.split("-");
  return `${d}/${m}/${y}`;
}

/** Last "week opening day" (0 = sunday … 6 = saturday) on or before `key`. */
function weekAnchor(key: string, startDow: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return addDays(key, -(((dow - startDow + 7) % 7)));
}

// =============================================================================
// Result shapes — unchanged, every page reads them.
// =============================================================================

export interface ScanResult {
  ok: boolean;
  studentId?: string;
  sessionId?: string;
  /** net price of ONE séance on that inscription. Money never moves on a
   *  presence any more — this only sizes the teacher's share and is what the
   *  receipt prints. */
  cost?: number;
  /** present | late | absent | cancelled (set on successful writes) */
  status?: AttendanceStatus;
  /** séances left on that inscription once the presence is written */
  remaining?: number;
  /** this presence took the last séance of the inscription */
  exhausted?: boolean;
  /** there was nothing left to take: the presence is kept and flagged */
  outOfSeances?: boolean;
  moduleName?: string;
  sessionStart?: string;
  sessionEnd?: string;
  /** on scan.tooEarly: start time (HH:mm) of the next séance today */
  nextStart?: string;
  /** on absent/cancel: how many séances were given back (0 or 1) */
  refunded?: number;
  /** group of the séance the scan was actually matched to */
  groupName?: string;
  /** the student is enrolled in ANOTHER group of the same course: he attended
   *  a sibling group ("rattrapage"), which is allowed and billed normally */
  otherGroup?: boolean;
  /** the group he is actually enrolled in (only set when otherGroup) */
  ownGroupName?: string;
  /** a "période gratuite" covered the séance: presence written, balance intact */
  free?: boolean;
  /** label of that free period */
  freePeriodName?: string;
  /** the séance happened BEFORE the enrollment's start date: presence written,
   *  balance strictly untouched */
  preStart?: boolean;
  /** that start date (YYYY-MM-DD), only set when preStart */
  enrollmentStart?: string;
  /** what was offered on this scan — free period or pre-start séance (the
   *  price NOT charged) */
  waived?: number;
  messageKey: string;
}

/** What one click on the présence sheet actually did. */
export interface PresenceResult {
  ok: boolean;
  messageKey: string;
  /** what is now written for that day — null when the row was removed */
  status?: AttendanceStatus | null;
  /** money taken off the solde by this click */
  charged?: number;
  /** money given back by this click */
  refunded?: number;
  /** the solde of that emploi once the click is applied */
  balance?: number;
  /** the row costs nothing (séance annulée) */
  noCharge?: boolean;
  moduleName?: string;
}

export interface TeacherSettlement {
  ok: boolean;
  net?: number;
  gross?: number;
  sessions?: number;
  acomptes?: number;
  absences?: number;
  messageKey?: string;
}

/** Result of a worker badge swipe (clock-in / clock-out). */
export interface WorkerScanResult {
  ok: boolean;
  workerId?: string;
  workerName?: string;
  date?: string;
  startAt?: string;
  minutes?: number;
  messageKey: string;
}

interface DataActions {
  loaded: boolean;
  fetchSchool: () => Promise<void>;
  fetchAll: () => Promise<void>;
  clear: () => void;

  scanCard: (rfidOrStudentId: string, when?: Date) => Promise<ScanResult>;
  markAttendance: (
    studentId: string,
    sessionId: string,
    status: "present" | "late" | "absent",
    opts?: { date?: string; slot?: number; allowDebt?: boolean; skipTeacherDue?: boolean },
  ) => Promise<ScanResult>;
  /**
   * The présence sheet writes through THIS action: one call per click, no
   * confirmation, fully reversible. It upserts the row of
   * `{student, emploi, day}` and moves the student's SOLDE by exactly the price
   * of one séance — forward on présent/absent, not at all on annulée, and
   * backwards when `status` is null (the click was a mistake).
   */
  setPresence: (args: {
    studentId: string;
    sessionId: string;
    date: string;
    /**
     * LAQUELLE DES SÉANCES DU JOUR. Un emploi qui tient le matin ET le soir en
     * a deux : elles se pointent, se décomptent et se paient séparément.
     * 0 (le défaut) = l'unique séance du jour, ou la première.
     */
    slot?: number;
    /** null undoes whatever was recorded that day */
    status: AttendanceStatus | null;
    /**
     * RATTRAPAGE D'UNE SÉANCE PASSÉE — le chevalier a été créé en retard mais
     * était bien là (ou absent) : la séance se facture normalement, même si
     * elle précède sa date d'inscription.
     */
    retro?: boolean;
    /**
     * UN INVITÉ — il est venu UNE FOIS sur un groupe qui n'est pas le sien.
     *
     * Le pointage d'un chevalier est normalement refusé hors de SON groupe
     * (`scan.wrongGroup`) : c'est ce qui empêche un badge de pointer n'importe
     * où. Un invité est l'exception demandée au comptoir — la réception le
     * CHERCHE, le choisit, et sa séance est écrite sur ce groupe-là sans
     * l'inscrire : ni emploi du temps ajouté à sa fiche, ni place sur la
     * feuille des séances suivantes.
     *
     * Pour le reste, la séance est CELLE DE TOUT LE MONDE : elle lui ouvre son
     * registre sur ce groupe (le solde que le guichet encaisse ensuite sur sa
     * ligne), elle se débite au prix qui est le sien, et elle doit sa part à
     * l'entraîneur qui l'a reçu.
     */
    guest?: boolean;
  }) => Promise<PresenceResult>;
  /**
   * Recharges the SOLDE of one emploi du temps. The money is booked on ONE of
   * that emploi's own months (M1, M2 …) — by default the month the student is
   * currently on.
   */
  addSold: (args: {
    studentId: string;
    subscriptionId: string;
    amount: number;
    monthCode?: string;
    description?: string;
    /**
     * WHERE the money comes from:
     *  - `cash` (default): the family paid at the desk — one inflow in the till,
     *  - `teacher_salary`: taken off a teacher-father's pay — NO cash movement,
     *  - `school_cash`: the school covered it out of its own caisse — the till
     *    carries BOTH the payment booked on the student and the outflow that
     *    paid for it, so the balance stays exact and the history says so.
     */
    source?: PaymentSource;
    /**
     * LE JOUR OÙ L'ARGENT EST ENTRÉ (YYYY-MM-DD), quand ce n'est pas
     * aujourd'hui. La réception encaisse parfois pour la veille — le versement,
     * son reçu et le mouvement de caisse portent alors CETTE date, et non celle
     * de la saisie. Absent = maintenant, le comportement de toujours.
     */
    date?: string;
    /**
     * ENCAISSER SANS INSCRIRE — le cas de l'INVITÉ d'une séance.
     *
     * Payer un emploi du temps y inscrit normalement le chevalier : c'est la
     * règle, et c'est ce qui fait qu'une avance versée au guichet ouvre la
     * place. Un invité, lui, est venu UNE FOIS sur un groupe qui n'est pas le
     * sien : régler cette séance ne doit pas l'y inscrire, sinon il
     * réapparaîtrait sur la feuille de la semaine suivante.
     *
     * Le registre et le versement sont écrits comme pour tout le monde ; seule
     * la fiche du chevalier n'est pas touchée. Sans effet s'il est déjà inscrit.
     */
    withoutSubscribing?: boolean;
  }) => Promise<{ ok: boolean; paymentId?: string; balance?: number; monthCode?: string }>;
  /**
   * UN FRAIS PORTÉ AU COMPTE D'UN CHEVALIER — la dette qui n'est pas de la
   * cotisation : un livre, une tenue, une sortie, un transport, un dégât.
   *
   * La réception tape un nom, un montant, une description facultative et une
   * date. Le frais s'inscrit sur la fiche du chevalier, apparaît en alerte sur la
   * feuille de présence de ses groupes, et y reste jusqu'à ce qu'il soit réglé.
   *
   * Passer un `id` déjà connu MODIFIE le frais au lieu d'en créer un second :
   * c'est ainsi qu'une faute de frappe se corrige.
   *
   * Un frais NE RETIENT PAS la paie d'un entraîneur : seule la cotisation le
   * fait. Un livre impayé ne regarde pas le professeur de mathématiques.
   */
  saveStudentCharge: (charge: {
    id?: string;
    studentId: string;
    name: string;
    amount: number;
    description?: string;
    date?: string;
  }) => Promise<{ ok: boolean; id?: string; messageKey?: string }>;
  /** Efface un frais et TOUS ses règlements — la caisse est reculée d'autant. */
  deleteStudentCharge: (id: string) => Promise<{ ok: boolean }>;
  /**
   * PORTE L'ENGAGEMENT DES EMPLOIS DU TEMPS AU COMPTE D'UN CHEVALIER.
   *
   * L'engagement est le frais d'entrée propre à UN créneau — la tenue,
   * l'équipement, l'assurance du groupe — fixé sur son tarif. Il naît le jour
   * où le chevalier rejoint ce créneau, sous la forme d'un frais ordinaire
   * qu'il règle en une ou plusieurs fois.
   *
   * IL NE NAÎT QU'UNE FOIS PAR EMPLOI : rejoindre, quitter puis rejoindre à
   * nouveau le même créneau ne le fait pas payer deux fois. C'est pour cela que
   * la fonction est idempotente, et qu'on peut l'appeler sans compter.
   *
   * Rend le nombre de frais réellement écrits.
   */
  applyEngagementCharges: (
    studentId: string,
    subscriptionIds: string[],
    date?: string,
    /**
     * RÉGLAGES DE L'ENGAGEMENT À LA CRÉATION, emploi par emploi :
     *  - `null` = engagement DÉSACTIVÉ pour cet emploi (aucun frais porté),
     *  - un nombre = engagement RÉDUIT à ce montant (au lieu du tarif du créneau),
     *  - absent = le tarif d'engagement ordinaire du créneau.
     */
    overrides?: Record<string, number | null | undefined>,
  ) => Promise<{ ok: boolean; written: number; total: number }>;
  /**
   * LA FAMILLE RÈGLE UN OU PLUSIEURS FRAIS, au guichet.
   *
   * Chaque ligne dit COMBIEN on verse sur CE frais-là — jamais plus que ce
   * qu'il reste dû. Un montant partiel est le cas normal : le frais demeure
   * ouvert pour la différence, et l'alerte le dit encore.
   *
   * Chaque ligne écrit son propre versement (`payments`, type `debt_payment`,
   * `chargeId` renseigné) et sa propre entrée en caisse : l'historique de
   * le chevalier lit alors « Frais — Livre de maths » comme n'importe quel autre
   * mouvement, et un reçu peut être imprimé.
   */
  payStudentCharges: (args: {
    studentId: string;
    lines: { chargeId: string; amount: number }[];
    /** le jour de l'encaissement (YYYY-MM-DD) — aujourd'hui quand absent */
    date?: string;
    description?: string;
  }) => Promise<{
    ok: boolean;
    paid?: number;
    rest?: number;
    paymentIds?: string[];
    messageKey?: string;
  }>;
  /**
   * LE CLUB COUVRE LA DETTE D'UN CHEVALIER, de sa propre caisse.
   *
   * Tant qu'un chevalier doit de l'argent, la part que ses séances rapportent à
   * l'entraîneur reste RETENUE : elle ne se règle pas. Quand le club décide de
   * ne pas faire attendre l'entraîneur, elle avance elle-même ce que le chevalier
   * doit — et la paie se débloque immédiatement.
   *
   * Tout ce que `studentHasDebt` regarde est couvert : les cartes dans le rouge,
   * les restes d'anciens paiements et les frais d'inscription. Restreindre à un
   * `subscriptionId` (et éventuellement à un `monthCode`) ne couvre que cette
   * dette-là — les autres restent dues et continuent de retenir la part.
   *
   * Deux mouvements sont écrits dans la caisse par dette couverte : le paiement
   * porté au crédit du chevalier, et la sortie qui l'a financé. Le solde de la
   * caisse est donc juste, et l'historique montre exactement ce qui s'est passé.
   */
  coverStudentDebt: (args: {
    studentId: string;
    /** ne couvrir que cet emploi du temps (absent = toutes ses dettes) */
    subscriptionId?: string;
    /** ne couvrir que cette carte de cet emploi */
    monthCode?: string;
    /**
     * LE CHOIX EXPLICITE DE LA CAISSE : les cartes à couvrir, et pour COMBIEN.
     *
     * Sans cette liste, le club avance tout ce qui retient la part de
     * l'entraîneur, au dinar près. Avec elle, la réception décide : elle coche
     * les cartes impayés qu'elle veut régler et corrige le montant de chacun à la
     * main — le club peut donc n'avancer qu'une partie d'une carte, et le reste
     * demeure dû par la famille. Une ligne à 0 est simplement ignorée.
     */
    lines?: { subscriptionId: string; monthCode: string; amount: number; label?: string }[];
    /** ce que le club règle sur les restes d'anciens paiements et les frais
     *  d'inscription (n'a de sens qu'avec `lines`) */
    otherAmount?: number;
    description?: string;
  }) => Promise<{ ok: boolean; amount?: number; rows?: number; messageKey?: string }>;
  /**
   * LA SCOLARITÉ D'UN FILS D'ENTRAÎNEUR, RÉGLÉE DEPUIS LA FEUILLE DU GROUPE.
   *
   * Deux chemins, et c'est la réception qui tranche au guichet :
   *
   *  - `source: "cash"` — la famille paie elle-même, maintenant. L'argent entre
   *    en caisse comme n'importe quel versement de chevalier, et RIEN n'est retenu au
   *    père : son salaire n'est pas amputé, l'écran de paie affiche simplement
   *    la carte « payée par la famille ».
   *  - `source: "teacher_debt"` — à porter sur le salaire du père. Le solde de
   *    l'enfant est crédité tout de suite (ses carte sortent du rouge, la part
   *    que ses séances rapportent se débloque) et le montant est inscrit en
   *    attente sur l'entraîneur : son prochain règlement le retient sur son net,
   *    une fois et une seule.
   *
   * Dans les deux cas, aucun règlement d'entraîneur n'a besoin d'être ouvert.
   */
  payTeacherChild: (args: {
    studentId: string;
    subscriptionId: string;
    monthCode: string;
    amount: number;
    /** "cash" = la famille paie, "teacher_debt" = à retenir sur le père */
    source: "cash" | "teacher_debt";
    description?: string;
  }) => Promise<{
    ok: boolean;
    paymentId?: string;
    debtId?: string;
    balance?: number;
    messageKey?: string;
  }>;
  /**
   * SUPPRIME UN EMPLOI DU TEMPS SANS RIEN EFFACER DE SON HISTOIRE.
   *
   * L'emploi disparaît de la grille, de la feuille de présence et du catalogue
   * d'inscription — mais sa ligne, son tarif et tout ce qui s'y rattache
   * restent : les présences pointées, les soldes et les paiements des chevaliers,
   * les parts dues à l'entraîneur. L'historique continue donc de les afficher
   * avec le nom du module, du groupe et de l'arène, au lieu de tirets.
   *
   * Les chevaliers inscrits en sont sortis à la date du jour, exactement comme une
   * désinscription : leur fiche garde le module, daté de la sortie.
   */
  /**
   * ENREGISTRE UN MODÈLE DE PÉRIODE — un nom, deux dates, et c'est tout.
   *
   * Il ne crée aucune saison, n'ouvre aucune carte et ne ferme rien : c'est un
   * RACCOURCI vers deux dates qu'on ouvre souvent. Passer un `id` déjà connu le
   * modifie au lieu d'en créer un second.
   */
  savePeriodTemplate: (input: {
    id?: string;
    name: string;
    startDate: string;
    endDate: string;
    description?: string;
  }) => Promise<{ ok: boolean; id?: string; messageKey?: string }>;
  /** Efface un modèle de période. Aucune donnée métier ne part avec lui. */
  deletePeriodTemplate: (id: string) => Promise<{ ok: boolean }>;
  /**
   * LE MOTEUR DES CARTES — il tourne seul, et ne dépend de rien.
   *
   * Trois gestes, et pas un de plus :
   *
   *  1. il OUVRE LA PREMIÈRE CARTE de tout emploi du temps vivant et tarifé qui
   *     n'en a pas encore. Personne n'a à la créer : un créneau qui a un prix
   *     vend des cartes, donc il en a une ;
   *  2. il DATE les cartes — une carte prend pour début le jour de sa première
   *     présence réelle, et pour fin celui de la séance qui l'a complétée ;
   *  3. il OUVRE LA SUIVANTE dès que la précédente est close, et jamais avant.
   *
   * Elle est appelée après chaque pointage et à l'ouverture des écrans qui
   * lisent les cartes. Elle est IDEMPOTENTE : la relancer ne crée rien de neuf.
   */
  syncCartes: () => Promise<{ ok: boolean; opened: number; closed: number }>;
  /**
   * FIXE LE JOUR OÙ LA PREMIÈRE CARTE D'UN CRÉNEAU EST CENSÉE COMMENCER.
   *
   * Une INTENTION, jamais un fait : la carte ne commence vraiment qu'au premier
   * pointage, et prend alors ce jour-là. Une carte déjà commencée ne se
   * réécrit plus — sa date vient des présences, et la retoucher ferait mentir
   * l'historique.
   */
  setFirstCarteStart: (
    sessionId: string,
    startDate: string,
  ) => Promise<{ ok: boolean; id?: string }>;
  /**
   * CRÉE OU RENOMME UNE CATÉGORIE DE PROGRAMME (randonnée, stage, compétition…).
   */
  saveProgramCategory: (input: {
    id?: string;
    name: string;
    color?: string;
  }) => Promise<{ ok: boolean; id?: string; messageKey?: string }>;
  /**
   * EFFACE UNE CATÉGORIE DE PROGRAMME.
   *
   * Les programmes qui la portaient ne sont PAS effacés : ils perdent
   * simplement leur nature, et se rangent sous « Sans catégorie ».
   */
  deleteProgramCategory: (id: string) => Promise<{ ok: boolean; programs?: number }>;
  /**
   * MUTE UN CHEVALIER D'UN EMPLOI DU TEMPS VERS UN AUTRE.
   *
   * Il quitte l'ancien créneau et rejoint le nouveau LÀ OÙ LE GROUPE EN EST —
   * exactement comme une inscription ordinaire. Trois choses le suivent :
   *
   *  - SON HISTOIRE reste entière sur l'ancien emploi : ses présences, ses
   *    paiements et ses dettes y demeurent, datés de sa sortie, et continuent
   *    de s'afficher sur sa fiche ;
   *  - SON SOLDE le suit : ce qui restait sur l'ancien créneau en est retiré et
   *    recrédité sur le nouveau, au dinar près. Aucun argent n'entre ni ne sort
   *    de la caisse — c'est le même argent qui change de case ;
   *  - SA DETTE NE LE SUIT PAS : un solde dans le rouge reste dû sur l'emploi
   *    où il a été creusé, sans quoi le nouveau groupe hériterait d'une dette
   *    qu'il n'a pas faite.
   *
   * Il disparaît aussitôt des feuilles de présence de l'ancien groupe et
   * apparaît sur celles du nouveau.
   */
  transferStudent: (args: {
    studentId: string;
    fromSubscriptionId: string;
    toSubscriptionId: string;
    /** le jour de la mutation (YYYY-MM-DD) — aujourd'hui quand absent */
    date?: string;
    /** transporter le solde restant (vrai par défaut) */
    moveBalance?: boolean;
    description?: string;
  }) => Promise<{
    ok: boolean;
    moved?: number;
    monthCode?: string;
    slotIndex?: number;
    messageKey?: string;
  }>;
  archiveSession: (
    sessionId: string,
  ) => Promise<{ ok: boolean; students?: number; subscriptions?: number }>;
  cancelAttendance: (attendanceId: string) => Promise<ScanResult>;
  /** Corrects one presence (status / date-time / amount charged); the balance
   *  moves by exactly the same delta. */
  updateAttendance: (
    attendanceId: string,
    fields: { status?: AttendanceStatus; occurredAt?: string; amount?: number },
  ) => Promise<ScanResult>;
  /** Removes one automatic weekly-absence charge and refunds it. */
  deleteAbsencePenalty: (penaltyId: string) => Promise<ScanResult>;
  /** Writes ONE tariff for every group of a course (same class + module +
   *  teacher), creating the missing ones. Returns how many groups were priced. */
  setSubscriptionPrice: (
    sessionId: string,
    price: number,
    opts?: {
      levelPrice?: number;
      periodMonths?: number;
      /** monthly formula: séances included in a month (0 = no monthly offer) */
      monthlySeances?: number;
      /** price of that month (defaults to séances × unit price) */
      monthlyPrice?: number;
      /** how much of the month price the school keeps */
      schoolMonthShare?: number;
      /**
       * LE TRANSPORT : la part du prix de la carte qui paie le ramassage. Elle
       * est prélevée AVANT le partage — ce qui reste se divise entre le club et
       * l'entraîneur. 0 = ce créneau n'a pas de transport.
       */
      transportMonthShare?: number;
      /** teacher pay for one séance (teacher month share / monthlySeances) */
      teacherPerSeance?: number;
      /**
       * L'ENGAGEMENT — le frais d'entrée propre à cet emploi du temps, porté au
       * compte du chevalier le jour de son inscription. 0 = aucun engagement.
       */
      engagementFee?: number;
      /** ce que l'engagement dit sur la fiche du chevalier */
      engagementDescription?: string;
    },
  ) => Promise<{ ok: boolean; groups?: number; created?: number; updated?: number }>;
  /**
   * Retire le tarif d'un cours entier (tous ses groupes).
   *
   * Comme la suppression d'un emploi du temps, elle ARCHIVE au lieu d'effacer :
   * un tarif effacé emporterait avec lui les inscriptions qui s'y accrochent —
   * donc les soldes — et rendrait illisibles les paiements déjà encaissés
   * dessus. Le tarif quitte le catalogue, ses chevaliers en sont désinscrits à la
   * date du jour, et tout l'historique reste nommé. Le redéfinir plus tard le
   * remet simplement en service.
   */
  deleteSubscriptionPrice: (sessionId: string) => Promise<{ ok: boolean; deleted?: number }>;
  /** Cost of every "période gratuite" (presences, students, total offered). */
  fetchFreePeriodStats: () => Promise<FreePeriodStat[]>;
  /** Bills every module a student has been absent on for a full week
   *  (idempotent). Returns how many weekly charges were written. */
  processWeeklyAbsences: () => Promise<{ ok: boolean; charged?: number; students?: number }>;
  settleTeacherPercentage: (teacherId: string) => Promise<TeacherSettlement>;

  /** Worker badge: 1st swipe of the day = clock-in, 2nd = clock-out. */
  scanWorkerCard: (code: string) => Promise<WorkerScanResult>;
  /** Freezes days started without a clock-out once the day is over. */
  freezeOpenWorkerShifts: () => Promise<{ ok: boolean; frozen?: number }>;
  /**
   * LE RÈGLEMENT D'UN TRAVAILLEUR — carte, journées, demi-journées ou heures.
   *
   * Une seule action pour les quatre contrats : elle écrit LA ligne de
   * règlement (`workerPayments`), sort l'argent de la caisse, et solde du même
   * mouvement tout ce qui a été retenu :
   *
   *  - les journées pointées choisies passent à « payée » (contrat horaire) ;
   *  - les acomptes et les absences retenus sont marqués payés, avec le numéro
   *    du règlement — ils ne reviennent JAMAIS sur le suivant.
   *
   * `amount` est ce qui sort réellement de la caisse : le net calculé, sauf
   * quand l'administration l'a corrigé à la main.
   */
  payWorker: (args: {
    workerId: string;
    /** ce que ce règlement solde : « 08/2026 », « 2026-08-14 », ou rien */
    periodKeys?: string[];
    /** contrat horaire : les journées pointées à régler */
    shiftIds?: string[];
    /** ce que les périodes valent avant retenues */
    gross: number;
    /** les acomptes retenus */
    acompteIds?: string[];
    /** les absences retenues */
    absenceIds?: string[];
    /** ce qui sort de la caisse */
    amount: number;
    /** le jour du versement (YYYY-MM-DD) — aujourd'hui quand absent */
    date?: string;
    description?: string;
  }) => Promise<{
    ok: boolean;
    paymentId?: string;
    net?: number;
    days?: number;
    minutes?: number;
    messageKey?: string;
  }>;
  /** Corrige un règlement déjà versé : le montant, la date, la description. */
  updateWorkerPayment: (
    id: string,
    fields: { amount?: number; date?: string; description?: string },
  ) => Promise<{ ok: boolean }>;
  /**
   * Annule un règlement : l'argent revient en caisse, et tout ce qu'il avait
   * soldé — journées, acomptes, absences — redevient dû.
   */
  deleteWorkerPayment: (id: string) => Promise<{ ok: boolean }>;
  /**
   * Settles the selected teacher timings ("YYYY-MM-DD|sessionId" keys).
   *
   * `amount` is what he actually takes home. Everything taken off on the way
   * there is settled in the same movement and never comes back: the dépenses
   * and acomptes listed in `expenseIds` / `acompteIds` are flagged paid, and
   * the soldes of the children in `childCharges` are cleared — the school is
   * paid for them out of their father's salary, so no cash changes hands.
   */
  payTeacherSessions: (args: {
    teacherId: string;
    /** legacy selection: "YYYY-MM-DD|sessionId" créneaux, settled whole */
    keys?: string[];
    /**
     * The EXACT dues settled — `unpaid_teacher_sessions` ids. Months are per
     * student, so two students of the same créneau may well sit in different
     * months: only an explicit list can settle one month without touching the
     * next. When given, it wins over `keys`.
     */
    dueIds?: string[];
    /** the exact passager rows (séances libres) settled alongside */
    passagerIds?: string[];
    /** net paid to the teacher */
    amount: number;
    /** what the séances earned him before the deductions */
    gross?: number;
    /** "group" = each emploi du temps priced its own séances */
    method: "fixed" | "percent" | "group";
    percentage?: number;
    details?: unknown[];
    /** the emploi-du-temps months this settlement closes */
    months?: TeacherPaymentMonth[];
    description?: string;
    /** dépenses cleared by this settlement */
    expenseIds?: string[];
    /** acomptes cleared by this settlement */
    acompteIds?: string[];
    /** children whose inscriptions this settlement pays for */
    childCharges?: TeacherChildCharge[];
    /** cotisations déjà créditées et portées sur lui (`TeacherChildDebt`) que ce
     *  règlement solde — elles ne reviendront pas sur le suivant */
    childDebtIds?: string[];
    /**
     * LES ARRIÉRÉS DÉBLOQUÉS joints au règlement : des parts d'une carte DÉJÀ
     * réglé, retenues à l'époque parce que le chevalier n'avait pas payé, et
     * libérées depuis. Elles sont soldées comme les autres dues, mais figées à
     * part pour que la fiche de paie et l'historique les distinguent de la carte
     * courant.
     */
    arrearDueIds?: string[];
    /** leur détail figé, tel qu'il s'imprime sur la fiche de paie */
    arrears?: TeacherPaymentArrear[];
    /**
     * LA PHOTOGRAPHIE DE L'ÉCRAN DE PAIE : les trois tables de la carte, figées.
     *
     * C'est elle que « voir le détail » réaffiche et que la fiche de paie
     * réimprime, des cartes plus tard — même si un chevalier a changé de groupe ou
     * si le tarif de l'emploi du temps a bougé depuis.
     */
    board?: TeacherPayBoard;
  }) => Promise<{ ok: boolean; paymentId?: string; sessions?: number; messageKey?: string }>;
  /**
   * CORRIGER UN RÈGLEMENT D'ENTRAÎNEUR DÉJÀ ENREGISTRÉ.
   *
   * Seuls le net versé, la date et le libellé se rectifient : ce que le
   * règlement a SOLDÉ (les présences, les dépenses, les acomptes) ne bouge pas,
   * sinon la paie de la carte suivante se rouvrirait toute seule. Le mouvement de
   * caisse suit le nouveau montant au dinar près.
   */
  updateTeacherPayment: (
    paymentId: string,
    fields: { amount?: number; description?: string; paidAt?: string },
  ) => Promise<{ ok: boolean; messageKey?: string }>;
  /**
   * ANNULER UN RÈGLEMENT D'ENTRAÎNEUR.
   *
   * Tout ce qu'il avait soldé REDEVIENT DÛ : les présences repassent en attente
   * de paiement, les dépenses et les acomptes reviennent sur le prochain
   * règlement, les cotisations portées sur le père aussi — et le mouvement de
   * caisse qui l'avait payé disparaît. La fiche de paie n'a donc jamais deux
   * versions d'une même vérité.
   */
  deleteTeacherPayment: (
    paymentId: string,
  ) => Promise<{ ok: boolean; amount?: number; messageKey?: string }>;
  /** Buys N séances on one inscription: creates or tops up the
   *  `{studentId, subscriptionId}` enrollment and writes the matching Payment
   *  (gross, remise, net, what was handed over, and the rest left owing). */
  createEnrollmentPayment: (args: {
    studentId: string;
    subscriptionId: string;
    seances: number;
    discountType?: DiscountType;
    discountValue?: number;
    amountPaid: number;
    startDate?: string;
    expiryDate?: string;
    description?: string;
    /** "month" buys a whole month: the séance counter is RESET to the pack and
     *  the inscription expires one month after `startDate`. */
    plan?: SubscriptionPlan;
    /** séances the bought month includes (defaults to the tariff's own) */
    monthSeances?: number;
    /** price of that month (defaults to the tariff's own) */
    packagePrice?: number;
  }) => Promise<{ ok: boolean; enrollmentId?: string; paymentId?: string; rest?: number }>;
  /** Rewrites the formula and the dates of ONE inscription (student × module)
   *  without touching the money — used when reception edits the inscription. */
  setEnrollmentPlan: (
    studentId: string,
    subscriptionId: string,
    fields: {
      plan?: SubscriptionPlan;
      startDate?: string;
      expiryDate?: string;
      monthSeances?: number;
    },
  ) => Promise<{ ok: boolean }>;
  /** Settles a student's debt oldest-first. Returns what is still owed. */
  payStudentDebt: (
    studentId: string,
    amount: number,
  ) => Promise<{ ok: boolean; settled?: number; remainingDebt?: number }>;
  /** Settles a student's debt for ONE school month only (M1…M11), oldest-first
   *  within that month. Used by the dashboard fiche and the debts screen. */
  payMonthDebt: (
    studentId: string,
    monthCode: string,
    amount: number,
    description?: string,
  ) => Promise<{ ok: boolean; settled?: number; remainingDebt?: number }>;
  /**
   * Registers a student on ONE emploi du temps, exactly where the group stands:
   * the month it is living and the séance being held on `date` (the next one
   * when nothing has been pointed that day). The séances that ran before him
   * are never his — they stay blank on the sheet, and the months he was not
   * part of do not list him.
   */
  subscribeStudent: (args: {
    studentId: string;
    subscriptionId: string;
    /** the day he comes in on (defaults to today) */
    date?: string;
    /**
     * Ce que l'écran a décidé pour l'engagement de ce créneau : `null` =
     * désactivé, un montant = réduit, absent = le tarif du créneau.
     */
    engagementOverride?: number | null;
  }) => Promise<{ ok: boolean; monthCode?: string; slotIndex?: number }>;
  /**
   * Takes a student OFF one emploi du temps. His history stays untouched —
   * présences, paiements and solde are kept, so re-registering him later finds
   * his money exactly where he left it; only his place on the roster goes.
   */
  unsubscribeStudent: (
    studentId: string,
    subscriptionId: string,
  ) => Promise<{ ok: boolean; balance?: number; leftOn?: string }>;
  /**
   * Removes ONE money movement of a student from his history: the solde it
   * credited is taken back off the emploi du temps, and the cash movement it
   * posted leaves the caisse with it. Used by the fiche chevalier and by the
   * group's présence sheet, so a mis-typed encaissement is undone where it was
   * made.
   */
  deleteStudentPayment: (
    paymentId: string,
  ) => Promise<{ ok: boolean; balance?: number; amount?: number; messageKey?: string }>;
  /**
   * Corrects ONE money movement: the amount, the month it is booked on, its
   * date or its wording. The solde moves by exactly the difference, and the
   * caisse follows.
   */
  updateStudentPayment: (
    paymentId: string,
    fields: { amount?: number; monthCode?: string; description?: string; date?: string },
  ) => Promise<{ ok: boolean; balance?: number; messageKey?: string }>;
  /**
   * Creates or rewrites a "sortie libre de groupe". Both cash movements — the
   * money in and the teacher's pay out — are written, rewritten or removed
   * with the row, so the caisse, la fiche de l'entraîneur et les rapports ne
   * peuvent pas diverger.
   */
  saveGroupSeance: (
    input: Omit<GroupSeance, "cashInId" | "cashOutId" | "createdAt"> & { createdAt?: string },
  ) => Promise<{ ok: boolean; id?: string }>;
  /** Deletes a sortie libre de groupe and both of its cash movements. */
  deleteGroupSeance: (id: string) => Promise<{ ok: boolean }>;
  /**
   * INSCRIRE UN OU PLUSIEURS CHEVALIERS DE PASSAGE SUR UNE SÉANCE.
   *
   * Un passager n'a pas de fiche, pas de solde et pas de carte : il paie la
   * séance sur place. La réception le nomme si elle le veut — un nom vide donne
   * simplement « Passager », parce qu'on ne retient pas toujours le nom de
   * quelqu'un qui vient une fois — et elle en saisit autant qu'il en est venu
   * d'un seul coup.
   *
   * Deux nombres suffisent : le prix TOTAL payé par un passager, et la part que
   * le club garde dessus. Le reste (`price − schoolShare`) est la part de
   * l'entraîneur : elle se règle avec le CARTE où la séance tombe, dans le
   * tableau « Retards de paiement & séances libres » de sa paie.
   *
   * L'argent entre en caisse tout de suite, comme n'importe quel encaissement,
   * et la séance n'apparaît QUE sur la feuille de présence de ce jour-là.
   */
  createPassagerSeances: (input: {
    sessionId: string;
    date: string;
    /** un nom par passager ; une chaîne vide devient « Passager » */
    names: string[];
    price: number;
    schoolShare: number;
    itemLabel?: string;
    startTime?: string;
    endTime?: string;
    /** le chevalier inscrit qui paie cette séance libre (un passager n'en a pas) */
    studentId?: string;
  }) => Promise<{ ok: boolean; ids?: string[]; total?: number; teacherTotal?: number }>;
  /** Uses up one séance of an inscription (attendance). */
  consumeSeance: (
    enrollmentId: string,
  ) => Promise<{ ok: boolean; remaining?: number; exhausted?: boolean }>;
  /** Stores/updates the printable portal password. */
  setStudentPassword: (studentId: string, password: string) => Promise<void>;
  /** Turns the weekly-absence billing on/off for a single module. */
  setModuleAbsenceRule: (moduleId: string, enabled: boolean, daysWindow?: number) => Promise<void>;
  // ---- LA VITRINE : FORMATIONS, ÉVÈNEMENTS ET LEURS INSCRITS --------------
  /**
   * CRÉE OU RÉÉCRIT UNE FORMATION (ou un évènement) DU SITE.
   *
   * Le nom de l'encadrant est RECOPIÉ sur la ligne au passage : le site est lu
   * sans compte, et la RLS ne rend pas la table des entraîneurs à un visiteur.
   * Sans cette copie, la carte publique afficherait un identifiant.
   */
  saveFormation: (input: {
    id?: string;
    kind: FormationKind;
    name: string;
    description?: string;
    startDate: string;
    startTime?: string;
    endDate: string;
    endTime?: string;
    days?: string[];
    trainerId?: string;
    trainerName?: string;
    trainerNote?: string;
    price?: number;
    seances?: number;
    images?: string[];
    hidden?: boolean;
  }) => Promise<{ ok: boolean; id?: string; messageKey?: string }>;
  /**
   * SUPPRIME UNE FORMATION, ET AVEC ELLE SES INSCRIPTIONS.
   *
   * Les FRAIS déjà portés aux chevaliers, eux, RESTENT : ils ont été facturés,
   * parfois payés, et effacer une dette parce qu'on retire une annonce du site
   * ferait disparaître de l'argent de la caisse. Ce que la suppression enlève,
   * c'est la vitrine et la liste des inscrits — pas la comptabilité.
   */
  deleteFormation: (id: string) => Promise<{ ok: boolean }>;
  /**
   * INSCRIT UN CHEVALIER SUR UNE FORMATION, ET DÉCIDE DE L'ARGENT.
   *
   * Deux cas, et un seul geste :
   *
   *   - `amountPaid > 0` : il paie tout de suite, en tout ou en partie. Le
   *     versement entre en caisse et le frais est soldé d'autant ;
   *   - `amountPaid = 0` : il paiera plus tard. Le frais reste ouvert, et le
   *     chevalier porte la dette exactement comme un livre impayé — visible sur
   *     sa fiche, sur la feuille de présence de son groupe et dans les rapports.
   *
   * C'est ce qui permet au site d'inscrire quelqu'un sans le faire payer en
   * ligne : l'inscription est réelle, l'argent viendra au comptoir.
   */
  enrollInFormation: (args: {
    formationId: string;
    studentId: string;
    /** le prix retenu — celui de la formation quand il est absent */
    price?: number;
    /** ce qui est versé DANS LA FOULÉE (0 = tout reste dû) */
    amountPaid?: number;
    /** le jour de l'inscription (YYYY-MM-DD) — aujourd'hui quand absent */
    date?: string;
    source?: AccountRequestSource;
  }) => Promise<{
    ok: boolean;
    id?: string;
    chargeId?: string;
    due?: number;
    paid?: number;
    messageKey?: string;
  }>;
  /** Retire un chevalier d'une formation. Le frais impayé part avec lui ; un
   *  frais déjà réglé, même en partie, reste — l'argent a bougé. */
  unenrollFormation: (id: string) => Promise<{ ok: boolean }>;

  deleteFrom: <K extends keyof Database>(key: K, id: string) => void;
  /**
   * EFFACE UNE LIGNE DE CAISSE, ET CE QU'ELLE A ÉCRIT AILLEURS.
   *
   * Un versement de chevalier passé en caisse a posé, dans la même seconde, une
   * ligne dans l'historique du chevalier et le crédit de son emploi du temps.
   * Le supprimer depuis le journal de caisse doit donc l'effacer DES DEUX
   * côtés — sinon le compte du chevalier garde un paiement que la caisse ne
   * connaît plus. Les autres mouvements (dépôts, retraits, dépenses…) s'effacent
   * simplement, comme avec `deleteFrom("cash", id)`.
   */
  deleteCashTransaction: (
    id: string,
  ) => Promise<{ ok: boolean; balance?: number; amount?: number; messageKey?: string }>;
  push: <K extends keyof Database>(
    key: K,
    item: Database[K] extends Array<infer T> ? T : never,
  ) => void;
  updateItem: <K extends keyof Database>(
    key: K,
    id: string,
    updatedFields: Partial<Database[K] extends Array<infer T> ? T : never>,
  ) => void;
  cashMove: (
    type: "deposit" | "withdraw",
    amount: number,
    description: string,
    date?: string,
    categoryId?: string,
    caisse?: CaisseKind,
  ) => void;

  // -------------------------------------------------------------------------
  //  LES DÉPENSES DU CLUB — et la sortie de caisse qui va avec
  // -------------------------------------------------------------------------
  /**
   * ÉCRIT OU CORRIGE UNE DÉPENSE, ET SA SORTIE DE CAISSE AVEC ELLE.
   *
   * Une dépense et sa ligne de caisse sont une seule chose vue de deux écrans.
   * L'écran des dépenses les écrivait séparément et ne corrigeait QUE la
   * première : modifier un montant laissait la caisse sur l'ancien chiffre,
   * supprimer une dépense laissait la sortie derrière elle, et une dépense
   * antidatée partait en caisse à la date de la SAISIE. Les trois sont réglés
   * ici, en un seul endroit, parce que les deux lignes partagent désormais un
   * identifiant dérivé (`expenseCashId`) au lieu d'un rapprochement par date.
   *
   * UNE DÉPENSE À ZÉRO N'EST PAS UN MOUVEMENT : on la note le jour où elle
   * arrive et on la chiffre quand la facture suit. Aucune ligne de caisse
   * n'est écrite tant que le montant est nul — et elle apparaît d'elle-même
   * dès qu'il est renseigné.
   */
  saveExpense: (input: {
    id?: string;
    name: string;
    categoryId?: string;
    amount: number;
    date: string;
  }) => Promise<{ ok: boolean; id?: string }>;
  /** Supprime une dépense ET la sortie de caisse qu'elle avait écrite. */
  deleteExpense: (id: string) => Promise<{ ok: boolean }>;
  /** Renomme une catégorie de dépense. Deux catégories du même nom ne se
   *  distinguent plus dans un total : le doublon est refusé. */
  renameExpenseCategory: (
    id: string,
    name: string,
  ) => Promise<{ ok: boolean; reason?: "empty" | "duplicate" | "missing" }>;
  /**
   * SUPPRIME UNE CATÉGORIE DE DÉPENSE.
   *
   * `reclassify` dit ce que deviennent ses dépenses : `"unclassify"` les rend
   * « non classées », un identifiant les déplace vers une autre catégorie.
   * Sans l'un ou l'autre, une catégorie encore portée par des dépenses n'est
   * pas supprimée — et c'est dit, plutôt que de laisser derrière soi des
   * dépenses qui pointent une ligne disparue, que la réplication réécrirait
   * ensuite sur une clé étrangère morte.
   */
  deleteExpenseCategory: (
    id: string,
    reclassify?: "unclassify" | (string & {}),
  ) => Promise<{ ok: boolean; moved?: number; reason?: "in_use" | "missing" }>;

  // -------------------------------------------------------------------------
  //  L'ÉCURIE
  // -------------------------------------------------------------------------
  /**
   * CRÉE OU MODIFIE UNE FICHE DE CHEVAL.
   *
   * Un cheval ACHETÉ (`origin: "purchase"`) avec un prix d'achat écrit un
   * mouvement de caisse en sortie — l'argent est réellement parti. La
   * modification ne le rejoue pas : elle AJUSTE le mouvement existant, sinon
   * corriger une faute de frappe sur un prix doublerait la dépense.
   */
  saveHorse: (input: Partial<Horse> & { name: string }) => Promise<{ ok: boolean; id?: string }>;
  /** Supprime un cheval, ses dépenses, ses versements et sa vente. */
  deleteHorse: (id: string) => Promise<{ ok: boolean }>;

  /** Enregistre la vente d'un cheval : la fiche passe à « vendu », l'acompte
   *  entre en caisse, et le reste dû devient une vente à crédit. */
  saveHorseSale: (input: {
    id?: string;
    horseId: string;
    buyerKind: "student" | "parent" | "external";
    buyerStudentId?: string;
    buyerParentId?: string;
    buyerName: string;
    buyerPhone?: string;
    buyerNote?: string;
    date: string;
    basePrice: number;
    discountType?: DiscountType;
    discountValue?: number;
    total: number;
    paid: number;
    description?: string;
  }) => Promise<{ ok: boolean; id?: string }>;
  /** Supprime une vente : le cheval redevient disponible, la caisse est reprise. */
  deleteHorseSale: (id: string) => Promise<{ ok: boolean }>;
  /** Encaisse une part du reste dû sur une vente à crédit. */
  payHorseSale: (args: {
    saleId: string;
    amount: number;
    date?: string;
    description?: string;
  }) => Promise<{ ok: boolean; id?: string }>;
  updateHorseSalePayment: (
    id: string,
    fields: { amount?: number; date?: string; description?: string },
  ) => Promise<{ ok: boolean }>;
  deleteHorseSalePayment: (id: string) => Promise<{ ok: boolean }>;

  /**
   * PORTE UNE DÉPENSE SUR UN CHEVAL.
   *
   * Cheval du club : la somme SORT DE LA CAISSE. Cheval en pension : elle
   * devient une DETTE de son propriétaire, et la caisse ne bouge pas.
   */
  saveHorseExpense: (input: {
    id?: string;
    horseId: string;
    categoryId?: string;
    categoryName?: string;
    amount: number;
    date: string;
    description?: string;
  }) => Promise<{ ok: boolean; id?: string }>;
  deleteHorseExpense: (id: string) => Promise<{ ok: boolean }>;
  /** Encaisse ce qu'un propriétaire doit sur les dépenses de son cheval. */
  payHorseOwner: (args: {
    horseId: string;
    amount: number;
    date?: string;
    description?: string;
  }) => Promise<{ ok: boolean; id?: string }>;
  updateHorseOwnerPayment: (
    id: string,
    fields: { amount?: number; date?: string; description?: string },
  ) => Promise<{ ok: boolean }>;
  deleteHorseOwnerPayment: (id: string) => Promise<{ ok: boolean }>;

  // -------------------------------------------------------------------------
  //  LES AUTRES DETTES
  // -------------------------------------------------------------------------
  saveOtherDebt: (input: {
    id?: string;
    studentId?: string;
    parentId?: string;
    personName: string;
    phone?: string;
    note?: string;
    amount: number;
    description?: string;
    date: string;
  }) => Promise<{ ok: boolean; id?: string }>;
  deleteOtherDebt: (id: string) => Promise<{ ok: boolean }>;
  payOtherDebt: (args: {
    debtId: string;
    amount: number;
    date?: string;
    description?: string;
  }) => Promise<{ ok: boolean; id?: string }>;
  updateOtherDebtPayment: (
    id: string,
    fields: { amount?: number; date?: string; description?: string },
  ) => Promise<{ ok: boolean }>;
  deleteOtherDebtPayment: (id: string) => Promise<{ ok: boolean }>;

  updateSchool: (updatedFields: Partial<School>) => void;
  restoreState: (dump: Partial<Database>) => void;
  reset: () => void;
}

export type DataStore = Database & DataActions;

// =============================================================================
// Pure selectors over a snapshot — the in-memory replacement for the SQL rules.
// =============================================================================

/** Identity of a cours: class + module + teacher. A séance libre stands alone. */
function courseKey(s: ScheduleSession): string {
  return s.isOpen ? `open-${s.id}` : `${s.classId}|${s.moduleId}|${s.teacherId}`;
}


interface EnrollmentView {
  subscriptionId: string;
  sessionId: string;
  session: ScheduleSession;
  price: number;
  discount?: SubscriptionDiscount;
  startDate?: string;
  expiryDate?: string;
  /** the séance-counted Enrollment row, when one exists */
  enrollmentId?: string;
  remaining: number;
}

/** Every module the student is enrolled in, resolved to its timing, its tariff
 *  and how many séances it has left. The reduction stored on the Enrollment
 *  wins over the legacy per-student map, since that is what was actually
 *  applied when the séances were bought. */
function enrollmentsOf(db: Database, student: Student): EnrollmentView[] {
  return student.subscriptionIds
    .map((subId) => {
      const sub = db.subscriptions.find((s) => s.id === subId);
      if (!sub) return null;
      const session = db.sessions.find((s) => s.id === sub.sessionId);
      if (!session) return null;
      const dates = student.subscriptionDates?.[subId];
      const row = db.enrollments.find(
        (e) => e.studentId === student.id && e.subscriptionId === subId,
      );
      const discount = row?.discount ?? student.subscriptionDiscounts?.[subId];
      return {
        subscriptionId: subId,
        sessionId: sub.sessionId,
        session,
        price: netPriceFor(studentListPrice(student, sub), discount),
        discount,
        startDate: row?.startDate ?? dates?.startDate,
        expiryDate: row?.expiryDate ?? dates?.expiryDate,
        enrollmentId: row?.id,
        remaining: row ? row.paidSeances - row.consumedSeances : 0,
      } satisfies EnrollmentView;
    })
    .filter(Boolean) as EnrollmentView[];
}

/** The enrollment that covers a given timing: his own group first, then any
 *  sibling group of the same cours (rattrapage). */
function enrollmentFor(
  db: Database,
  student: Student,
  session: ScheduleSession,
  onDate: string,
): EnrollmentView | undefined {
  const all = enrollmentsOf(db, student);
  const own = all.find((e) => e.sessionId === session.id);
  if (own) return own;
  return all
    .filter(
      (e) =>
        e.session.moduleId === session.moduleId &&
        e.session.classId === session.classId &&
        (!e.expiryDate || e.expiryDate >= onDate),
    )
    .sort((a, b) => (a.startDate ?? "").localeCompare(b.startDate ?? ""))[0];
}

/** The free period covering that class on that day, if any. */
function activeFreePeriod(
  db: Database,
  classIds: string[],
  onDate: string,
): FreePeriod | undefined {
  return db.freePeriods
    .filter(
      (fp) =>
        fp.active &&
        onDate >= fp.startDate &&
        onDate <= fp.endDate &&
        (fp.allClasses || fp.classIds.some((c) => classIds.includes(c))),
    )
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
}

/**
 * What the teacher earns on ONE séance of a given emploi du temps. When the
 * emploi carries a monthly split (month price -> school share -> teacher
 * remainder / séances), that fixed per-séance price wins; otherwise the
 * teacher's own percentage contract applies.
 *
 * A teacher paid "par groupe" is priced by the emplois du temps ONLY: if the
 * one he just taught carries no split yet, the séance simply owes him nothing
 * until the abonnement is given one — his fiche has no rate of its own.
 *
 * The STUDENT's case then has the last word, exactly as the fiche promises:
 *  - `special` (cotisation offerte SUR CET EMPLOI DU TEMPS): neither the school
 *    nor the teacher is paid. La gratuité se coche module par module, donc un
 *    même chevalier peut très bien rapporter sur un autre de ses emplois,
 *  - `school_only`: the school is paid, the listed teachers are not,
 *  - `reduction`: the teacher grants his own part of the remise, so it comes
 *    off his share and not off the school's.
 */
function teacherDueFor(
  db: Database,
  session: ScheduleSession,
  sub: Subscription | undefined,
  base: number,
  student?: Student,
): number {
  if (student) {
    if (isFreeSub(student, sub?.id)) return 0;
    // « Club seule » : l'option se coche emploi par emploi. Sur un emploi
    // ACTIVÉ l'entraîneur ne touche rien pour ce chevalier ; sur un emploi non
    // activé, sa part se calcule comme pour n'importe qui d'autre.
    if (isSchoolOnlySub(student, sub?.id, session.teacherId)) return 0;
  }

  const perSeance = sub?.teacherPerSeance ?? 0;
  const gross =
    perSeance > 0
      ? positiveMoney(perSeance)
      : teacherShare(db, session.teacherId, base);

  // La moitié « entraîneur » de la remise, calculée par le MÊME helper que
  // celui qui l'affiche sur la paie et qui la retire du prix du chevalier : les
  // deux côtés du partage ne peuvent donc pas diverger.
  return positiveMoney(gross - caseReductionCut(student, "teacher", gross, sub));
}

function teacherShare(db: Database, teacherId: string | undefined, base: number): number {
  if (!teacherId) return 0;
  const teacher = db.teachers.find((t) => t.id === teacherId);
  // "monthly" is paid by contract and "per_group" by the emploi du temps —
  // neither earns a percentage of what the student paid.
  if (!teacher || teacher.paymentType !== "percentage") return 0;
  return positiveMoney((base * (teacher.percentage ?? 0)) / 100);
}

const MODULE_NAME = (db: Database, id: string) => db.modules.find((m) => m.id === id)?.name ?? "";
const GROUP_NAME = (db: Database, id: string) => db.groups.find((g) => g.id === id)?.name ?? "";

// Le frein de la facturation automatique des absences : une fois par session
// d'application suffit, et le traitement est de toute façon idempotent.
let lastAbsenceRun: string | null = null;

const SCAN_EARLY_MARGIN = 30; // min before the start the card is already accepted
const SCAN_LATE_AFTER = 30; // min after the start a presence counts as "late"
const SCAN_COOLDOWN_MIN = 30; // min before the SAME timing accepts a new swipe
const SCAN_DOUBLE_SWIPE_SEC = 60; // reader sometimes sends two frames

export const useData = create<DataStore>((set, get) => ({
  ...emptyDatabase(),
  loaded: false,

  /** The establishment alone — the login screen needs its name and logo before
   *  anyone is signed in, and that row is readable without an account. */
  fetchSchool: async () => {
    try {
      set({ school: await loadSchool() });
    } catch (err) {
      console.error("[supabase] fetchSchool", err);
    }
  },

  /** Lit la base ENTIÈRE en un passage. Chaque écran travaille ensuite sur cet
   *  instantané, et `lib/supabase/persist.ts` renvoie vers la base tout ce qui
   *  y change. Ce que la lecture ramène dépend du compte : la RLS filtre à la
   *  source (le comptoir voit le club, un parent voit ses enfants). */
  fetchAll: async () => {
    try {
      const db = await loadDatabase();
      set({ ...db, loaded: true });
    } catch (err) {
      console.error("[supabase] fetchAll", err);
      set({ loaded: true });
    }
  },

  clear: () => set({ ...emptyDatabase(), loaded: false }),

  // ---------------------------------------------------------------------------
  // Check-in — schedule matching, cross-group rattrapage, free periods,
  // pre-start enrollments, deduction, presence, teacher payout.
  // ---------------------------------------------------------------------------
  scanCard: async (rfidOrStudentId, when) => {
    const db = get();
    const code = rfidOrStudentId.trim();
    const student = db.students.find((s) => s.rfid === code || s.id === code);
    if (!student) return { ok: false, messageKey: "scan.notFound" };

    const now = when ?? new Date();
    const today = dateKey(now);
    const dow = dayOf(now);
    const nowMin = minutesOf(now);

    // Anti double-swipe: very short, across every timing.
    const lastAny = db.attendance
      .filter((a) => a.studentId === student.id)
      .map((a) => new Date(a.timestamp).getTime())
      .sort((a, b) => b - a)[0];
    if (
      lastAny !== undefined &&
      now.getTime() >= lastAny &&
      now.getTime() - lastAny < SCAN_DOUBLE_SWIPE_SEC * 1000
    ) {
      return { ok: false, studentId: student.id, messageKey: "scan.cooldown" };
    }

    const enrollments = enrollmentsOf(db, student);
    const eligible = (se: ScheduleSession) =>
      enrollments.some(
        (e) =>
          e.session.moduleId === se.moduleId &&
          e.session.classId === se.classId &&
          (!e.expiryDate || e.expiryDate >= today),
      );

    // Un emploi du temps supprimé ne tient plus séance : une carte scannée ne
    // peut plus y être pointée, même si tout son passé reste lisible.
    const scheduledToday = db.sessions.filter(
      (se) =>
        !se.archivedAt &&
        se.days.includes(dow) &&
        (!se.periodStart || se.periodStart <= today) &&
        (!se.periodEnd || se.periodEnd >= today),
    );

    // An emploi may run at different hours depending on the weekday — and hold
    // TWO séances the same day — so every comparison below reads the hours OF
    // TODAY, séance par séance, jamais l'horaire par défaut de l'emploi.
    /** Le rang de la séance du jour que l'heure courante désigne. */
    const slotOf = (se: ScheduleSession) => slotAtMinutes(se, dow, nowMin, SCAN_EARLY_MARGIN);
    const startsAt = (se: ScheduleSession) =>
      timeToMinutes(sessionTimesOn(se, dow, slotOf(se)).startTime);
    const endsAt = (se: ScheduleSession) =>
      timeToMinutes(sessionTimesOn(se, dow, slotOf(se)).endTime);

    const matched = scheduledToday
      .filter(
        (se) =>
          nowMin >= startsAt(se) - SCAN_EARLY_MARGIN && nowMin <= endsAt(se) && eligible(se),
      )
      .sort((a, b) => {
        const started = (s: ScheduleSession) => (nowMin >= startsAt(s) ? 0 : 1);
        const own = (s: ScheduleSession) => (enrollments.some((e) => e.sessionId === s.id) ? 0 : 1);
        return (
          started(a) - started(b) ||
          own(a) - own(b) ||
          Math.abs(startsAt(a) - nowMin) - Math.abs(startsAt(b) - nowMin)
        );
      })[0];

    if (!matched) {
      const eligibleToday = scheduledToday.filter(eligible);
      if (eligibleToday.length > 0) {
        const upcoming = eligibleToday
          .map(startsAt)
          .filter((m) => m - SCAN_EARLY_MARGIN > nowMin)
          .sort((a, b) => a - b)[0];
        if (upcoming !== undefined) {
          return {
            ok: false,
            studentId: student.id,
            messageKey: "scan.tooEarly",
            nextStart: minutesToTime(upcoming),
          };
        }
        return { ok: false, studentId: student.id, messageKey: "scan.sessionEnded" };
      }

      const validEnr = enrollments.filter((e) => !e.expiryDate || e.expiryDate >= today);
      if (enrollments.length > 0 && validEnr.length === 0) {
        return { ok: false, studentId: student.id, messageKey: "scan.subscriptionExpired" };
      }

      const runningNow = db.sessions.some(
        (se) =>
          !se.archivedAt &&
          se.days.includes(dow) &&
          nowMin >= startsAt(se) - SCAN_EARLY_MARGIN &&
          nowMin <= endsAt(se),
      );
      return {
        ok: false,
        studentId: student.id,
        messageKey: runningNow ? "scan.notEligible" : "scan.noSessionToday",
      };
    }

    /** La séance du jour que le badge vient pointer (0 = l'unique / la première). */
    const matchedSlot = slotOf(matched);

    // Anti re-swipe on the SAME timing (30 min) — et sur LA MÊME séance : la
    // séance du soir ne doit pas être refusée à cause de celle du matin.
    const lastSame = db.attendance
      .filter(
        (a) =>
          a.studentId === student.id &&
          a.sessionId === matched.id &&
          (a.slot ?? 0) === matchedSlot,
      )
      .map((a) => new Date(a.timestamp).getTime())
      .sort((a, b) => b - a)[0];
    if (
      lastSame !== undefined &&
      now.getTime() >= lastSame &&
      now.getTime() - lastSame < SCAN_COOLDOWN_MIN * 60000
    ) {
      return {
        ok: false,
        studentId: student.id,
        sessionId: matched.id,
        messageKey: "scan.cooldown",
      };
    }

    const moduleName = MODULE_NAME(db, matched.moduleId);
    const groupName = GROUP_NAME(db, matched.groupId);
    const ownGroup = enrollments.some((e) => e.sessionId === matched.id);
    const ownGroupName = ownGroup
      ? undefined
      : GROUP_NAME(
          db,
          enrollments.find(
            (e) =>
              e.session.moduleId === matched.moduleId && e.session.classId === matched.classId,
          )?.session.groupId ?? "",
        ) || undefined;

    // The student may ONLY be marked present on the exact group he is enrolled
    // in. Attending a sibling group of the same cours (rattrapage) is refused —
    // séances libres are the only shared timing and are exempt.
    if (!ownGroup && !matched.isOpen) {
      return {
        ok: false,
        studentId: student.id,
        sessionId: matched.id,
        moduleName,
        groupName,
        ownGroupName,
        otherGroup: true,
        messageKey: "scan.wrongGroup",
      };
    }

    const already = db.attendance.find(
      (a) =>
        a.studentId === student.id &&
        a.sessionId === matched.id &&
        dateKey(a.timestamp) === today &&
        (a.slot ?? 0) === matchedSlot,
    );
    if (already) {
      const enr = enrollmentFor(db, student, matched, today);
      return {
        ok: true,
        studentId: student.id,
        sessionId: matched.id,
        cost: 0,
        remaining: enr ? Math.max(0, enr.remaining) : undefined,
        moduleName,
        groupName,
        otherGroup: !ownGroup,
        ownGroupName,
        sessionStart: sessionTimesOn(matched, dow, matchedSlot).startTime,
        sessionEnd: sessionTimesOn(matched, dow, matchedSlot).endTime,
        messageKey: "scan.alreadyPresent",
      };
    }

    // An enrollment that has run out of TIME is refused outright: unlike an
    // empty séance counter, there is nothing to regularise at the desk.
    const enrollment = enrollmentFor(db, student, matched, today);
    if (enrollment?.expiryDate && enrollment.expiryDate < today) {
      return {
        ok: false,
        studentId: student.id,
        sessionId: matched.id,
        moduleName,
        groupName,
        sessionStart: sessionTimesOn(matched, dow, matchedSlot).startTime,
        sessionEnd: sessionTimesOn(matched, dow, matchedSlot).endTime,
        messageKey: "scan.subscriptionExpired",
      };
    }

    // Net price: his OWN tariff (with his reduction) even on a sibling group.
    // It is no longer charged to anybody — it only sizes the teacher's share.
    const scannedSub = db.subscriptions.find((s) => s.sessionId === matched.id);
    const fallbackPrice = studentListPrice(student, scannedSub, 0);
    const price = enrollment?.price ?? fallbackPrice;

    const enrollmentStart = enrollment?.startDate;
    const beforeStart = !!enrollmentStart && enrollmentStart > today;

    const freePeriod = activeFreePeriod(
      db,
      [matched.classId, ...(matched.classIds ?? [])],
      today,
    );
    const isFreePeriod = !!freePeriod;

    // A free period and a not-yet-started enrollment are both "offered": the
    // presence is written and NO séance is taken off the counter.
    // Cet emploi du temps est-il offert à CET chevalier ? La gratuité se coche
    // module par module, donc la question n'a de sens qu'avec l'abonnement.
    const freeHere = isFreeSub(student, scannedSub?.id);
    const offered = isFreePeriod || beforeStart;
    const waived = offered && !freeHere ? price : 0;
    const cost = freeHere || offered ? 0 : price;

    const status: "present" | "late" =
      nowMin > startsAt(matched) + SCAN_LATE_AFTER ? "late" : "present";

    // The teacher taught the séance: an offered one still pays.
    const teacherBase =
      (isFreePeriod && (freePeriod?.payTeachers ?? true)) || beforeStart ? waived : cost;
    const teacherDue = teacherDueFor(db, matched, scannedSub, teacherBase, student);

    /**
     * UN CHEVALIER QUI N'A JAMAIS RIEN VERSÉ N'A PAS ENCORE DE LIGNE DE SOLDE.
     *
     * La feuille de présence la lui ouvre au premier pointage ; le badge, lui,
     * le laissait entrer SANS rien débiter — si bien qu'un chevalier badgé
     * toute une carte sans payer ne devait rien. La ligne est ouverte ici aussi,
     * vide, et son solde plonge dans le rouge exactement comme sur la feuille.
     */
    const openedEnrollment: Enrollment | undefined =
      ownGroup && enrollment && !enrollment.enrollmentId && scannedSub
        ? {
            id: uid("enr"),
            studentId: student.id,
            subscriptionId: scannedSub.id,
            paidSeances: 0,
            consumedSeances: 0,
            balance: 0,
            startDate: student.subscriptionDates?.[scannedSub.id]?.startDate,
            monthSeances: cycleSizeOf(scannedSub),
            createdAt: new Date().toISOString(),
          }
        : undefined;
    const enrollmentId = enrollment?.enrollmentId ?? openedEnrollment?.id;

    // Burn ONE séance and take its price off the SOLDE of that emploi — exactly
    // what the présence sheet does, so a badge and a click can never disagree.
    // A student whose solde is already empty is still let in: it simply goes
    // into the red and the desk regularises it.
    const consumes = !freeHere && !offered && !!enrollmentId;
    const before = enrollment?.remaining ?? 0;
    const outOfSeances = consumes && before <= 0;
    const remaining = consumes ? Math.max(0, before - 1) : Math.max(0, before);

    const record: AttendanceRecord = {
      ...authorStamp(),
      id: uid("att"),
      studentId: student.id,
      sessionId: matched.id,
      timestamp: now.toISOString(),
      amountDeducted: cost,
      status,
      slot: matchedSlot || undefined,
      substituteGroup: !ownGroup,
      freePeriodId: isFreePeriod ? freePeriod!.id : undefined,
      waivedAmount: waived,
      preStart: beforeStart && !isFreePeriod,
    };

    set((state) => {
      const patch: Partial<DataStore> = {
        attendance: [...state.attendance, record],
      };
      if (consumes) {
        const rows = openedEnrollment ? [...state.enrollments, openedEnrollment] : state.enrollments;
        patch.enrollments = rows.map((e) =>
          e.id === enrollmentId
            ? {
                ...e,
                consumedSeances: e.consumedSeances + 1,
                balance: money((e.balance ?? 0) - cost),
              }
            : e,
        );
      }
      // Une part NULLE n'est pas une dette : le chevalier est offert ou « club
      // seule » sur cet emploi, l'entraîneur n'a rien à toucher pour lui, et
      // une ligne à 0 DA le ferait réapparaître sur sa fiche de paie.
      if (matched.teacherId && teacherDue > 0) {
        patch.unpaidTeacher = [
          ...state.unpaidTeacher,
          {
            id: uid("utp"),
            teacherId: matched.teacherId,
            sessionId: matched.id,
            studentId: student.id,
            amount: teacherDue,
            date: now.toISOString(),
            slot: matchedSlot || undefined,
            paid: false,
          },
        ];
      }
      return patch;
    });

    // Le badge fait avancer la carte du groupe exactement comme un clic sur la
    // feuille : sans cela, une carte pointée au badge ne se fermait jamais.
    void get().syncCartes();

    return {
      ok: true,
      studentId: student.id,
      sessionId: matched.id,
      cost,
      status,
      remaining,
      exhausted: consumes && before === 1,
      outOfSeances,
      moduleName,
      groupName,
      otherGroup: !ownGroup,
      ownGroupName,
      sessionStart: sessionTimesOn(matched, dow, matchedSlot).startTime,
      sessionEnd: sessionTimesOn(matched, dow, matchedSlot).endTime,
      free: isFreePeriod,
      freePeriodName: isFreePeriod ? freePeriod!.name || undefined : undefined,
      preStart: beforeStart && !isFreePeriod,
      enrollmentStart: beforeStart ? enrollmentStart : undefined,
      waived,
      messageKey: status === "late" ? "scan.successLate" : "scan.success",
    };
  },

  // Manual attendance sheet — exactly the same rules as the badge.
  markAttendance: async (studentId, sessionId, status, opts) => {
    const db = get();
    const student = db.students.find((s) => s.id === studentId);
    if (!student) return { ok: false, messageKey: "scan.notFound" };
    const session = db.sessions.find((s) => s.id === sessionId);
    if (!session) return { ok: false, messageKey: "attendance.sessionNotFound" };

    const date = opts?.date ?? dateKey(new Date());
    const daySlot = Math.max(0, Math.round(opts?.slot ?? 0));
    const [y, m, d] = date.split("-").map(Number);
    const day = JS_DAYS[new Date(y, m - 1, d).getDay()];
    if (!session.days.includes(day)) {
      return { ok: false, messageKey: "attendance.notScheduledThatDay" };
    }

    const moduleName = MODULE_NAME(db, session.moduleId);
    const groupName = GROUP_NAME(db, session.groupId);

    const existing = db.attendance.find(
      (a) =>
        a.studentId === studentId &&
        a.sessionId === sessionId &&
        dateKey(a.timestamp) === date &&
        (a.slot ?? 0) === daySlot,
    );

    // UNE ABSENCE SE PAIE COMME UNE PRÉSENCE : elle passe par la même porte que
    // la feuille de présence, qui débite le prix de la séance du solde. Elle ne
    // « rend » plus la séance comme autrefois.
    if (status === "absent") {
      const res = await get().setPresence({ studentId, sessionId, date, slot: daySlot, status });
      if (!res.ok) return { ok: false, messageKey: res.messageKey, moduleName };
      return {
        ok: true,
        studentId,
        sessionId,
        cost: res.charged ?? 0,
        status: "absent",
        messageKey: "attendance.markedAbsent",
        moduleName,
        groupName,
      };
    }

    if (existing) {
      set((state) => ({
        attendance: state.attendance.map((a) => (a.id === existing.id ? { ...a, status } : a)),
      }));
      return { ok: true, messageKey: "attendance.statusUpdated", cost: 0, status };
    }

    const ownGroup = student.subscriptionIds.some(
      (id) => db.subscriptions.find((s) => s.id === id)?.sessionId === sessionId,
    );

    // A student can only be presented on his own group. Marking him on another
    // group of the same cours is refused (séances libres excepted).
    if (!ownGroup && !session.isOpen) {
      return { ok: false, messageKey: "scan.wrongGroup", moduleName };
    }

    const enrollment = enrollmentFor(db, student, session, date);
    // The emploi's own subscription: it is what carries the per-groupe teacher
    // share, so it is looked up whether or not the price falls back on it.
    const markedSub = db.subscriptions.find((s) => s.sessionId === sessionId);
    let price = enrollment?.price;
    let enrollmentStart = enrollment?.startDate;
    if (price === undefined) {
      if (!session.isOpen) return { ok: false, messageKey: "attendance.notEnrolled" };
      price = studentListPrice(student, markedSub, session.openPrice ?? 0);
      enrollmentStart = undefined;
    }

    if (enrollment?.expiryDate && enrollment.expiryDate < date) {
      return { ok: false, messageKey: "scan.subscriptionExpired", moduleName };
    }

    const beforeStart = !!enrollmentStart && enrollmentStart > date;
    const freePeriod = activeFreePeriod(db, [session.classId, ...(session.classIds ?? [])], date);
    const isFreePeriod = !!freePeriod;

    const freeHere = isFreeSub(student, markedSub?.id);
    const offered = isFreePeriod || beforeStart;
    const waived = offered && !freeHere ? price : 0;
    const cost = freeHere || offered ? 0 : price;

    const teacherBase =
      (isFreePeriod && (freePeriod?.payTeachers ?? true)) || beforeStart ? waived : cost;
    const teacherDue = opts?.skipTeacherDue
      ? 0
      : teacherDueFor(db, session, markedSub, teacherBase, student);

    const occurred =
      date === dateKey(new Date()) && daySlot === 0
        ? new Date().toISOString()
        : new Date(`${date}T${startTimeOnDate(session, date, daySlot)}:00`).toISOString();

    const consumes = !freeHere && !offered && !!enrollment?.enrollmentId;
    const before = enrollment?.remaining ?? 0;
    const outOfSeances = consumes && before <= 0;
    const remaining = consumes ? Math.max(0, before - 1) : Math.max(0, before);

    const record: AttendanceRecord = {
      ...authorStamp(),
      id: uid("att"),
      studentId,
      sessionId,
      timestamp: occurred,
      amountDeducted: cost,
      status,
      slot: daySlot || undefined,
      substituteGroup: !ownGroup,
      freePeriodId: isFreePeriod ? freePeriod!.id : undefined,
      waivedAmount: waived,
      preStart: beforeStart && !isFreePeriod,
    };

    set((state) => {
      const patch: Partial<DataStore> = { attendance: [...state.attendance, record] };
      if (consumes) {
        patch.enrollments = state.enrollments.map((e) =>
          e.id === enrollment!.enrollmentId
            ? {
                ...e,
                consumedSeances: e.consumedSeances + 1,
                balance: (e.balance ?? 0) - cost,
              }
            : e,
        );
      }
      // Idem : une part nulle (chevalier offert ou « club seule » sur cet emploi)
      // n'ouvre aucune dette et ne doit pas figurer sur la fiche de paie.
      if (session.teacherId && !opts?.skipTeacherDue && teacherDue > 0) {
        patch.unpaidTeacher = [
          ...state.unpaidTeacher,
          {
            id: uid("utp"),
            teacherId: session.teacherId,
            sessionId,
            studentId,
            amount: teacherDue,
            date: occurred,
            slot: daySlot || undefined,
            paid: false,
          },
        ];
      }
      return patch;
    });

    return {
      ok: true,
      studentId,
      sessionId,
      cost,
      status,
      remaining,
      exhausted: consumes && before === 1,
      outOfSeances,
      moduleName,
      groupName,
      otherGroup: !ownGroup,
      free: isFreePeriod,
      freePeriodName: isFreePeriod ? freePeriod!.name || undefined : undefined,
      preStart: beforeStart && !isFreePeriod,
      enrollmentStart: beforeStart ? enrollmentStart : undefined,
      waived,
      messageKey: status === "late" ? "scan.successLate" : "scan.success",
    };
  },

  /**
   * The présence sheet writes through here: ONE click, no confirmation, and
   * always reversible.
   *
   * The row of `{student, emploi, day}` is upserted, and the student's SOLDE on
   * that emploi moves by exactly the price of one séance:
   *  - `present` / `late` / `absent` -> the séance is burnt and its price is
   *    taken off the solde,
   *  - EXCEPT when the absence is the student's very first record on that
   *    emploi: his month has not opened yet, so it costs him nothing,
   *  - `cancelled` -> the séance did not happen: nothing burnt, nothing taken,
   *  - `null` -> the click was a mistake: the row goes and the money comes back.
   */
  setPresence: async ({
    studentId,
    sessionId,
    date,
    slot = 0,
    status,
    retro = false,
    guest = false,
  }) => {
    const db = get();
    const student = db.students.find((s) => s.id === studentId);
    if (!student) return { ok: false, messageKey: "scan.notFound" };
    const session = db.sessions.find((s) => s.id === sessionId);
    if (!session) return { ok: false, messageKey: "attendance.sessionNotFound" };
    /** La séance visée dans la journée — 0 quand le jour n'en tient qu'une. */
    const daySlot = Math.max(0, Math.round(slot || 0));

    const moduleName = MODULE_NAME(db, session.moduleId);
    const sub = db.subscriptions.find((x) => x.sessionId === sessionId);
    // A student enrolled on the emploi but who has never paid has no solde row
    // yet. He still has to be pointed — and his solde still has to go into the
    // red — so the row is opened here, empty, the first time he is marked.
    let enrollment = sub
      ? db.enrollments.find((e) => e.studentId === studentId && e.subscriptionId === sub.id)
      : undefined;
    // UN INVITÉ N'A PAS DE REGISTRE SUR CE GROUPE — sa séance lui en ouvre un,
    // exactement comme au premier pointage d'un inscrit qui n'a jamais payé :
    // c'est lui qui porte le prix de la séance, et c'est sur lui que le guichet
    // encaisse. Son emploi du temps, lui, n'est pas touché : il n'est pas
    // inscrit, et la feuille de la séance suivante repart sans lui.
    if (!enrollment && sub && (guest || student.subscriptionIds.includes(sub.id))) {
      enrollment = {
        id: uid("enr"),
        studentId,
        subscriptionId: sub.id,
        paidSeances: 0,
        consumedSeances: 0,
        balance: 0,
        startDate: student.subscriptionDates?.[sub.id]?.startDate,
        monthSeances: cycleSizeOf(sub),
        createdAt: new Date().toISOString(),
      };
      const opened = enrollment;
      set((state) => ({ enrollments: [...state.enrollments, opened] }));
    }
    const discount =
      enrollment?.discount ?? (sub ? student.subscriptionDiscounts?.[sub.id] : undefined);
    // « Club seule » : il ne paie que la part du club, jamais celle de
    // l'entraîneur — que personne ne lui versera.
    const listPrice = studentListPrice(student, sub, session.openPrice ?? 0);

    const existing = db.attendance.find(
      (a) =>
        a.studentId === studentId &&
        a.sessionId === sessionId &&
        dateKey(a.timestamp) === date &&
        (a.slot ?? 0) === daySlot,
    );

    // What the row already written for that day costs today — undoing it gives
    // exactly that back.
    const undoBillable = !!existing && existing.status !== "cancelled" && !existing.noCharge;
    const undoCharge = undoBillable ? existing!.amountDeducted || 0 : 0;
    const balanceBefore = enrollment?.balance ?? 0;

    // On ne retire QUE la dette de la séance repointée : la séance du matin ne
    // doit pas emporter celle du soir, ni l'inverse.
    const dropDayRows = (rows: UnpaidTeacherSession[]) =>
      rows.filter(
        (u) =>
          !(
            u.studentId === studentId &&
            u.sessionId === sessionId &&
            !u.paid &&
            dateKey(u.date) === date &&
            (u.slot ?? 0) === daySlot
          ),
      );

    if (status === null) {
      if (!existing) {
        return {
          ok: true,
          messageKey: "attendance.nothingToUndo",
          status: null,
          balance: balanceBefore,
          moduleName,
        };
      }
      set((state) => ({
        attendance: state.attendance.filter((a) => a.id !== existing.id),
        unpaidTeacher: dropDayRows(state.unpaidTeacher),
        enrollments: enrollment
          ? state.enrollments.map((e) =>
              e.id === enrollment.id
                ? {
                    ...e,
                    consumedSeances: Math.max(0, e.consumedSeances - (undoBillable ? 1 : 0)),
                    balance: money((e.balance ?? 0) + undoCharge),
                  }
                : e,
            )
          : state.enrollments,
      }));
      return {
        ok: true,
        messageKey: "attendance.undone",
        status: null,
        refunded: undoCharge,
        balance: money(balanceBefore + undoCharge),
        moduleName,
      };
    }

    // A student may only be marked on HIS own group (séances libres excepted,
    // et un INVITÉ que la réception a cherché puis choisi elle-même).
    const ownGroup = !!sub && student.subscriptionIds.includes(sub.id);
    if (!ownGroup && !session.isOpen && !guest) {
      return { ok: false, messageKey: "scan.wrongGroup", moduleName };
    }

    /**
     * UNE ABSENCE COÛTE UNE SÉANCE, COMME UNE PRÉSENCE — TOUJOURS.
     *
     * La place du chevalier était réservée, l'entraîneur était là : le club
     * débite le prix de la séance de son solde, qu'il soit venu ou non. Il n'y
     * avait autrefois qu'une exception — la toute première séance, quand elle
     * était une absence — et c'est elle qui faisait dire à la réception que
     * « l'absence ne descend pas du solde ». Elle disparaît.
     *
     * Seule une séance ANNULÉE pour le groupe ne coûte rien. Une séance tenue
     * avant le début de sa facturation, ou pendant une période gratuite, reste
     * offerte (la ligne le dit, `waivedAmount`).
     */
    const freePeriod = activeFreePeriod(db, [session.classId, ...(session.classIds ?? [])], date);
    const startDate = enrollment?.startDate ?? student.subscriptionDates?.[sub?.id ?? ""]?.startDate;
    /**
     * PLACÉ SUR UNE SÉANCE PASSÉE : les séances depuis son placement sont À LUI,
     * et la réception les régularise une à une. Pointées depuis la feuille du
     * jour concerné comme depuis la fenêtre de régularisation, elles se
     * facturent normalement — jamais comme une séance « avant le début ».
     */
    const placedFrom = sub ? student.subscriptionDates?.[sub.id]?.placementDate : undefined;
    const inPlacement = !!placedFrom && date >= placedFrom;
    const beforeStart = !retro && !inPlacement && !!startDate && startDate > date;

    const noCharge = status === "cancelled";
    const offered = !noCharge && (!!freePeriod || beforeStart || isFreeSub(student, sub?.id));
    const netPrice = netPriceFor(listPrice, discount);
    const charge = noCharge || offered ? 0 : netPrice;
    const waived = offered ? netPrice : 0;

    /**
     * L'HEURE ÉCRITE SUR LA LIGNE — celle de SA séance.
     *
     * Deux séances le même jour se rangent dans l'ordre parce que leurs heures
     * diffèrent. Écrire « maintenant » pour les deux, dès qu'on pointe le jour
     * même, les rendrait indiscernables : la ligne prend donc toujours l'heure
     * de début de la séance visée quand le jour en tient plusieurs.
     */
    const occurred =
      date === dateKey(new Date()) && daySlot === 0
        ? new Date().toISOString()
        : new Date(`${date}T${startTimeOnDate(session, date, daySlot)}:00`).toISOString();

    const record: AttendanceRecord = {
      ...authorStamp(),
      id: existing?.id ?? uid("att"),
      studentId,
      sessionId,
      timestamp: existing?.timestamp ?? occurred,
      amountDeducted: charge,
      status,
      slot: daySlot || undefined,
      substituteGroup: !ownGroup,
      freePeriodId: freePeriod && !noCharge ? freePeriod.id : undefined,
      waivedAmount: waived,
      preStart: beforeStart && !freePeriod && !noCharge,
      noCharge: noCharge || undefined,
    };

    // The teacher earns on the séances that happened; an annulée pays nobody.
    const teacherBase = noCharge ? 0 : charge || waived;
    const teacherDue = teacherDueFor(db, session, sub, teacherBase, student);
    const billable = !noCharge;

    set((state) => {
      const patch: Partial<DataStore> = {
        attendance: existing
          ? state.attendance.map((a) => (a.id === record.id ? record : a))
          : [...state.attendance, record],
        unpaidTeacher: dropDayRows(state.unpaidTeacher),
      };
      if (enrollment) {
        patch.enrollments = state.enrollments.map((e) =>
          e.id === enrollment.id
            ? {
                ...e,
                consumedSeances: Math.max(
                  0,
                  e.consumedSeances - (undoBillable ? 1 : 0) + (billable ? 1 : 0),
                ),
                balance: money((e.balance ?? 0) + undoCharge - charge),
              }
            : e,
        );
      }
      if (session.teacherId && billable && teacherDue > 0) {
        patch.unpaidTeacher = [
          ...(patch.unpaidTeacher as UnpaidTeacherSession[]),
          {
            id: uid("utp"),
            teacherId: session.teacherId,
            sessionId,
            studentId,
            amount: teacherDue,
            date: record.timestamp,
            slot: daySlot || undefined,
            paid: false,
          },
        ];
      }
      return patch;
    });

    /**
     * LE POINTAGE FAIT AVANCER LA CARTE.
     *
     * C'est ici, et nulle part ailleurs, qu'une carte prend sa date de début,
     * se ferme sur sa dernière séance, et laisse la place à la suivante. Le
     * moteur est idempotent : l'appeler à chaque clic ne crée rien de trop.
     */
    void get().syncCartes();

    return {
      ok: true,
      messageKey: "attendance.saved",
      status,
      charged: charge,
      refunded: undoCharge,
      balance: money(balanceBefore + undoCharge - charge),
      noCharge,
      moduleName,
    };
  },

  /**
   * Recharges the SOLDE of one emploi du temps. The money is booked on ONE of
   * that emploi's own months — by default the month the student is walking
   * through right now on it.
   */
  addSold: async ({
    studentId,
    subscriptionId,
    amount,
    monthCode,
    description,
    source,
    date,
    withoutSubscribing = false,
  }) => {
    const db = get();
    const student = db.students.find((s) => s.id === studentId);
    const sub = db.subscriptions.find((s) => s.id === subscriptionId);
    if (!student || !sub) return { ok: false };

    const credit = positiveMoney(amount || 0);
    if (credit <= 0) return { ok: false };

    const code = monthCode || currentCycleCode(db, studentId, subscriptionId);
    // Le jour du versement : celui que la réception a choisi, sinon maintenant.
    const now = isoOn(date);
    const today = dateKey(new Date());
    const existing = db.enrollments.find(
      (e) => e.studentId === studentId && e.subscriptionId === subscriptionId,
    );
    const enrollmentId = existing?.id ?? uid("enr");
    const packSeances = cycleSizeOf(sub);
    const unit = Math.max(1, netPriceFor(studentListPrice(student, sub), existing?.discount));

    const enrollment: Enrollment = existing
      ? { ...existing, balance: money((existing.balance ?? 0) + credit) }
      : {
          id: enrollmentId,
          studentId,
          subscriptionId,
          paidSeances: 0,
          consumedSeances: 0,
          balance: credit,
          startDate: student.subscriptionDates?.[subscriptionId]?.startDate ?? today,
          plan: student.subscriptionDates?.[subscriptionId]?.plan,
          monthSeances: packSeances,
          createdAt: now,
        };
    // The séance counter follows the money, so the old screens keep reading a
    // coherent "séances restantes".
    enrollment.paidSeances =
      enrollment.consumedSeances + Math.max(0, Math.floor((enrollment.balance ?? 0) / unit));

    const payment: Payment = {
      ...authorStamp(),
      id: uid("pay"),
      studentId,
      enrollmentId,
      subscriptionId,
      monthCode: code,
      seancesPurchased: Math.round(credit / unit),
      unitPrice: unit,
      grossTotal: credit,
      netTotal: credit,
      amountPaid: credit,
      rest: 0,
      type: "subscription_payment",
      paidFrom: source ?? "cash",
      date: now,
      description:
        description?.trim() ||
        `Solde ${code} — ${MODULE_NAME(db, sub ? db.sessions.find((x) => x.id === sub.sessionId)?.moduleId ?? "" : "")}`,
    };

    /**
     * Ce que la caisse enregistre :
     *  - un versement de la famille : une entrée, comme toujours ;
     *  - un règlement sur le salaire du père : RIEN, l'argent n'a jamais
     *    traversé le tiroir (l'entraîneur touche simplement moins) ;
     *  - une cotisation PORTÉE sur le salaire du père : rien non plus, et pour
     *    la même raison — le club sera payée le jour de la paie, en versant
     *    moins ; la retenue en attente vit dans `teacherChildDebts` ;
     *  - une dette couverte par le club : l'entrée portée au crédit du chevalier
     *    ET la sortie qui l'a financée. Les deux s'annulent, si bien que le
     *    solde de la caisse ne bouge que du jour où l'entraîneur est payé —
     *    et l'historique montre noir sur blanc que le club a avancé l'argent.
     */
    const studentLabel = `${student.firstName} ${student.lastName}`.trim();
    const cashRows: CashTransaction[] =
      // `transfer` : le solde d'un autre emploi du temps, déplacé. L'argent
      // était DÉJÀ entré le jour où la famille l'a versé — le compter une
      // seconde fois gonflerait la recette d'une somme que personne n'a
      // apportée.
      source === "teacher_salary" || source === "teacher_debt" || source === "transfer"
        ? []
        : [
            {
              ...authorStamp(),
              id: studentPaymentCashId(payment.id),
              type: "student_payment" as const,
              amount: credit,
              date: now,
              description:
                source === "school_cash"
                  ? `Dette ${code} de ${studentLabel} réglée par le club`
                  : `Solde ${code} — ${studentLabel}`,
            },
            ...(source === "school_cash"
              ? [
                  {
                    ...authorStamp(),
                    id: studentPaymentCashId(payment.id, "club"),
                    type: "student_debt" as const,
                    amount: -credit,
                    date: now,
                    description: `Caisse club → dette ${code} de ${studentLabel} (${
                      description?.trim() || "part entraîneur débloquée"
                    })`,
                  },
                ]
              : []),
          ];

    /**
     * L'INVITÉ RESTE NON INSCRIT. Son registre porte le versement, sa fiche
     * n'est pas touchée : la feuille de la séance suivante repart sans lui.
     */
    const keepOut = withoutSubscribing && !student.subscriptionIds.includes(subscriptionId);

    set((state) => ({
      enrollments: existing
        ? state.enrollments.map((e) => (e.id === enrollmentId ? enrollment : e))
        : [...state.enrollments, enrollment],
      payments: [...state.payments, payment],
      students: keepOut
        ? state.students
        : state.students.map((st) =>
        st.id === studentId
          ? {
              ...st,
              subscriptionIds: st.subscriptionIds.includes(subscriptionId)
                ? st.subscriptionIds
                : [...st.subscriptionIds, subscriptionId],
              subscriptionDates: {
                ...st.subscriptionDates,
                [subscriptionId]: {
                  ...st.subscriptionDates?.[subscriptionId],
                  subscribedAt: st.subscriptionDates?.[subscriptionId]?.subscribedAt ?? today,
                  startDate: st.subscriptionDates?.[subscriptionId]?.startDate ?? today,
                },
              },
            }
          : st,
          ),
      cash: cashRows.length > 0 ? [...state.cash, ...cashRows] : state.cash,
    }));

    return { ok: true, paymentId: payment.id, balance: enrollment.balance, monthCode: code };
  },

  /**
   * UN FRAIS PORTÉ AU COMPTE D'UN CHEVALIER, ou la correction d'un frais existant.
   *
   * Trois champs suffisent — un nom, un montant, une date — et la description
   * reste facultative parce que la plupart du temps le nom dit tout.
   *
   * Corriger un frais NE TOUCHE PAS ce qui a déjà été versé dessus : baisser le
   * montant sous ce qui est encaissé le solde simplement, et l'alerte s'éteint.
   */
  applyEngagementCharges: async (studentId, subscriptionIds, date, overrides) => {
    const db = get();
    if (!db.students.some((s) => s.id === studentId)) return { ok: false, written: 0, total: 0 };

    const day = date || dateKey(new Date());
    const rows: StudentCharge[] = [];
    let total = 0;
    const studentNow = db.students.find((s) => s.id === studentId);
    /** emplois dont le drapeau « engagement désactivé » change : id -> valeur */
    const waiveFlags = new Map<string, boolean>();

    for (const subId of [...new Set(subscriptionIds)]) {
      const sub = db.subscriptions.find((s) => s.id === subId);
      const hasOverride = !!overrides && subId in overrides && overrides[subId] !== undefined;
      const override = overrides?.[subId];
      const waivedBefore = !!studentNow?.subscriptionDates?.[subId]?.engagementWaived;
      // Engagement DÉSACTIVÉ pour cet emploi : rien n'est porté au compte, et
      // la décision est RETENUE sur sa fiche — rouvrir la fiche ou le
      // réinscrire ne la fait pas réapparaître.
      if (override === null) {
        if (!waivedBefore) waiveFlags.set(subId, true);
        continue;
      }
      // Pas de consigne explicite ici, mais il a déjà été désactivé : on respecte
      // ce choix (c'est le cas de `subscribeStudent`, qui ne sait rien de l'écran).
      if (!hasOverride && waivedBefore) continue;
      // Une consigne explicite (montant) RÉACTIVE un engagement désactivé.
      if (hasOverride && waivedBefore) waiveFlags.set(subId, false);
      // Engagement RÉDUIT : on porte le montant choisi au lieu du tarif du créneau.
      const fee =
        override != null
          ? positiveMoney(Math.min(override, sub?.engagementFee ?? override))
          : positiveMoney(sub?.engagementFee ?? 0);
      if (!sub || fee <= 0) continue;

      // Déjà porté pour ce créneau : on ne le repose pas. Un chevalier qui
      // revient sur un groupe qu'il avait quitté ne rachète pas sa tenue.
      const already = db.studentCharges.some(
        (c) => c.studentId === studentId && c.origin === "engagement" && c.subscriptionId === subId,
      );
      if (already) continue;

      // Un emploi OFFERT n'engage à rien : la gratuité d'un cas spécial couvre
      // le créneau entier, frais d'entrée compris.
      const student = db.students.find((s) => s.id === studentId);
      if (student && isFreeSub(student, subId)) continue;

      total += fee;
      rows.push({
        ...authorStamp(),
        id: uid("chg"),
        studentId,
        name: "Engagement",
        amount: fee,
        description:
          sub.engagementDescription?.trim() || `Engagement — ${subscriptionTitleOf(db, subId)}`,
        date: day,
        origin: "engagement",
        subscriptionId: subId,
        paidAmount: 0,
        paid: false,
        createdAt: new Date().toISOString(),
      });
    }

    if (waiveFlags.size > 0) {
      set((state) => ({
        students: state.students.map((st) => {
          if (st.id !== studentId) return st;
          const dates = { ...(st.subscriptionDates ?? {}) };
          for (const [subId, waived] of waiveFlags) {
            const entry = { ...(dates[subId] ?? {}) };
            if (waived) entry.engagementWaived = true;
            else delete entry.engagementWaived;
            dates[subId] = entry;
          }
          return { ...st, subscriptionDates: dates };
        }),
      }));
    }

    if (rows.length === 0) return { ok: true, written: 0, total: 0 };

    set((state) => ({ studentCharges: [...state.studentCharges, ...rows] }));
    return { ok: true, written: rows.length, total };
  },

  saveStudentCharge: async ({ id, studentId, name, amount, description, date }) => {
    const db = get();
    if (!db.students.some((s) => s.id === studentId)) {
      return { ok: false, messageKey: "student.notFound" };
    }
    const label = (name ?? "").trim();
    if (!label) return { ok: false, messageKey: "charge.nameRequired" };
    const due = positiveMoney(amount || 0);
    if (due <= 0) return { ok: false, messageKey: "charge.amountRequired" };

    const day = date || dateKey(new Date());
    const note = description?.trim() || undefined;
    const existing = id ? db.studentCharges.find((c) => c.id === id) : undefined;

    if (existing) {
      const alreadyPaid = positiveMoney(existing.paidAmount ?? 0);
      const patched: StudentCharge = {
        ...existing,
        name: label,
        amount: due,
        description: note,
        date: day,
        paid: alreadyPaid >= due,
      };
      set((state) => ({
        studentCharges: state.studentCharges.map((c) => (c.id === existing.id ? patched : c)),
      }));
      return { ok: true, id: existing.id };
    }

    const charge: StudentCharge = {
      ...authorStamp(),
      id: id ?? uid("chg"),
      studentId,
      name: label,
      amount: due,
      description: note,
      date: day,
      origin: "manual",
      paidAmount: 0,
      paid: false,
      createdAt: new Date().toISOString(),
    };
    set((state) => ({ studentCharges: [...state.studentCharges, charge] }));
    return { ok: true, id: charge.id };
  },

  /**
   * EFFACE UN FRAIS ET TOUT CE QU'IL A ENCAISSÉ.
   *
   * Un frais saisi par erreur ne se « solde » pas : il n'a jamais existé. Ses
   * règlements partent avec lui et la caisse est reculée d'autant, sinon la
   * recette du jour compterait de l'argent qui n'aurait pas dû entrer.
   */
  deleteStudentCharge: async (id) => {
    const db = get();
    const charge = db.studentCharges.find((c) => c.id === id);
    if (!charge) return { ok: false };

    const settlements = db.payments.filter((p) => p.chargeId === id);
    // Le mouvement de caisse écrit à côté porte le MÊME horodatage et le même
    // montant : c'est ce qui l'identifie, comme pour la suppression d'un
    // versement de cotisation.
    const cashIds = new Set<string>();
    for (const pay of settlements) {
      const row = db.cash.find(
        (c) =>
          c.type === "student_payment" &&
          c.date === pay.date &&
          c.amount === pay.amountPaid &&
          !cashIds.has(c.id),
      );
      if (row) cashIds.add(row.id);
    }

    set((state) => ({
      studentCharges: state.studentCharges.filter((c) => c.id !== id),
      payments: state.payments.filter((p) => p.chargeId !== id),
      cash: cashIds.size > 0 ? state.cash.filter((c) => !cashIds.has(c.id)) : state.cash,
    }));
    return { ok: true };
  },

  /**
   * LA FAMILLE RÈGLE SES FRAIS, en une fois ou en plusieurs.
   *
   * Ligne par ligne : on ne verse jamais plus que ce qu'un frais doit encore,
   * et ce qui n'est pas versé RESTE DÛ — le frais demeure ouvert et continue
   * d'alerter. Chaque ligne laisse sa trace dans l'historique du chevalier et son
   * entrée en caisse, si bien qu'un reçu peut toujours être réimprimé.
   */
  payStudentCharges: async ({ studentId, lines, date, description }) => {
    const db = get();
    const student = db.students.find((s) => s.id === studentId);
    if (!student) return { ok: false, messageKey: "student.notFound" };

    const now = isoOn(date);
    const studentLabel = `${student.firstName} ${student.lastName}`.trim();
    const note = description?.trim();

    const payments: Payment[] = [];
    const cashRows: CashTransaction[] = [];
    const patched = new Map<string, StudentCharge>();
    let paid = 0;

    for (const line of lines ?? []) {
      const charge = db.studentCharges.find((c) => c.id === line.chargeId);
      if (!charge || charge.studentId !== studentId) continue;
      const already = positiveMoney(charge.paidAmount ?? 0);
      const left = positiveMoney(charge.amount - already);
      // Encaisser au-delà du dû ferait de la monnaie que personne ne réclame :
      // le versement est plafonné à ce qui reste.
      const take = Math.min(positiveMoney(line.amount || 0), left);
      if (take <= 0) continue;

      const payment: Payment = {
      ...authorStamp(),
        id: uid("pay"),
        studentId,
        chargeId: charge.id,
        seancesPurchased: 0,
        unitPrice: 0,
        grossTotal: take,
        netTotal: take,
        amountPaid: take,
        // Ce qui reste dû vit sur le frais, jamais sur le versement : un `rest`
        // ici serait lu comme une cotisation impayée et retiendrait la part d'un
        // entraîneur qui n'a rien à voir avec ce livre.
        rest: 0,
        type: "debt_payment",
        paidFrom: "cash",
        date: now,
        description: note ? `${note} — ${charge.name}` : `Frais — ${charge.name}`,
      };
      payments.push(payment);
      cashRows.push({
        ...authorStamp(),
        id: studentPaymentCashId(payment.id),
        type: "student_payment",
        amount: take,
        date: now,
        // Le libellé dit QUOI (l'engagement, la tenue…), POUR QUEL créneau et
        // POUR QUI : la caisse se lit et se cherche sans ouvrir la fiche.
        description: `Frais « ${charge.name} »${
          charge.subscriptionId ? ` (${subscriptionTitleOf(db, charge.subscriptionId)})` : ""
        } — ${studentLabel}`,
      });

      const nextPaid = money(already + take);
      patched.set(charge.id, {
        ...charge,
        paidAmount: nextPaid,
        paid: nextPaid >= charge.amount,
        paymentId: payment.id,
      });
      paid = money(paid + take);
    }

    if (payments.length === 0) return { ok: false, messageKey: "debt.nothingDue" };

    set((state) => ({
      payments: [...state.payments, ...payments],
      cash: [...state.cash, ...cashRows],
      studentCharges: state.studentCharges.map((c) => patched.get(c.id) ?? c),
    }));

    // Ce que le chevalier doit ENCORE sur ses frais, l'encaissement fait.
    const rest = get()
      .studentCharges.filter((c) => c.studentId === studentId)
      .reduce((t, c) => t + positiveMoney(c.amount - (c.paidAmount ?? 0)), 0);

    return { ok: true, paid, rest: money(rest), paymentIds: payments.map((p) => p.id) };
  },

  /**
   * Le club avance ce qu'un chevalier doit, pour que l'entraîneur soit payé
   * aujourd'hui. Voir la description de l'action sur l'interface : tout ce qui
   * retient la part de l'entraîneur est couvert — les cartes dans le rouge, les
   * restes d'anciens paiements et les frais d'inscription.
   */
  coverStudentDebt: async ({
    studentId,
    subscriptionId,
    monthCode,
    lines,
    otherAmount,
    description,
  }) => {
    const db = get();
    const student = db.students.find((s) => s.id === studentId);
    if (!student) return { ok: false, messageKey: "student.notFound" };

    const summary = studentDebtSummary(db, studentId);
    /**
     * Deux façons de décider ce que le club avance :
     *
     *  - la réception a coché les cartes et corrigé les montants (`lines`) : on
     *    règle EXACTEMENT ce qu'elle a saisi, jamais plus que ce qui est dû sur
     *    la carte — un montant partiel laisse le reste à la charge de la famille ;
     *  - rien n'a été précisé : le club avance tout ce qui retient la part de
     *    l'entraîneur, comme le bouton le promet depuis toujours.
     */
    const picked = (lines ?? []).filter((l) => Math.round(l.amount || 0) > 0);
    const explicit = picked.length > 0 || (otherAmount ?? 0) > 0;

    const rows = explicit
      ? picked.map((l) => {
          const known = summary.soldRows.find(
            (r) => r.subscriptionId === l.subscriptionId && r.code === l.monthCode,
          );
          return {
            subscriptionId: l.subscriptionId,
            sessionId: known?.sessionId ?? "",
            label: l.label ?? known?.label ?? "Emploi du temps",
            code: l.monthCode,
            // Avancer plus que ce que la carte doit créerait une avance sur le
            // solde payée par le club : on plafonne au dû.
            debt: known ? Math.min(Math.round(l.amount), known.debt) : Math.round(l.amount),
          };
        }).filter((r) => r.debt > 0)
      : summary.soldRows.filter(
          (r) =>
            (!subscriptionId || r.subscriptionId === subscriptionId) &&
            (!monthCode || r.code === monthCode),
        );
    // Restreindre à un emploi du temps ne touche QUE ses carte : les restes et
    // les frais d'inscription ne relèvent d'aucun emploi en particulier, ils ne
    // sont donc soldés que quand toute la dette est couverte.
    const whole = !subscriptionId && !monthCode;
    const otherDue = summary.rests + summary.registrationDue;
    const otherPaid = explicit
      ? Math.min(Math.max(0, Math.round(otherAmount ?? 0)), otherDue)
      : whole
        ? otherDue
        : 0;
    // Les restes s'éteignent avant les frais d'inscription : c'est la plus
    // ancienne dette, et c'est celle qui bloque la part de l'entraîneur.
    const rests = Math.min(summary.rests, otherPaid);
    const registration = otherPaid - rests;

    const total = rows.reduce((t, r) => t + r.debt, 0) + rests + registration;
    if (total <= 0) return { ok: false, amount: 0, rows: 0, messageKey: "debt.nothingDue" };

    const label = description?.trim() || "Dette avancée par le club";

    // Carte par carte : chaque versement porte sa provenance et pose ses deux
    // mouvements de caisse, donc l'historique reste lisible ligne par ligne.
    //
    // ET CHAQUE AVANCE DEVIENT UN FRAIS AU COMPTE DE LE CHEVALIER. Le club a sorti
    // cet argent sans jamais l'encaisser : la cotisation, elle, est soldée — la
    // part de l'entraîneur se débloque — mais la FAMILLE doit maintenant cette
    // somme au club. Sans ce frais, la dette disparaissait de toutes les
    // fiches à la seconde où le club la couvrait, et plus personne au guichet
    // ne savait qu'il fallait la réclamer.
    const advanceCharges: StudentCharge[] = [];
    const stamp = new Date().toISOString();
    const advanceDay = dateKey(new Date());
    for (const row of rows) {
      const res = await get().addSold({
        studentId,
        subscriptionId: row.subscriptionId,
        amount: row.debt,
        monthCode: row.code,
        source: "school_cash",
        description: `${label} — ${row.label} (${row.code})`,
      });
      advanceCharges.push({
        id: uid("chg"),
        studentId,
        name: `${label} — ${row.label} (${row.code})`,
        amount: row.debt,
        description:
          "Réglé par la caisse du club pour débloquer la part de l'entraîneur : " +
          "la famille doit cette somme au club.",
        date: advanceDay,
        origin: "school_advance",
        sourcePaymentId: res.paymentId,
        subscriptionId: row.subscriptionId,
        monthCode: row.code,
        paidAmount: 0,
        paid: false,
        createdAt: stamp,
      });
    }
    if (advanceCharges.length > 0) {
      set((state) => ({ studentCharges: [...state.studentCharges, ...advanceCharges] }));
    }

    // Les restes d'anciens paiements et les frais d'inscription se soldent en
    // une seule écriture : ils ne portent ni emploi du temps ni carte.
    if (rests > 0 || registration > 0) {
      const now = new Date().toISOString();
      const settled = rests + registration;
      // Du plus ancien au plus récent, jusqu'à épuisement de ce que le club a
      // décidé d'avancer : un règlement partiel laisse les restes suivants dus.
      let left = rests;
      const cleared = new Map<string, number>();
      for (const p of db.payments
        .filter((p) => p.studentId === studentId && p.rest > 0)
        .sort((a, b) => a.date.localeCompare(b.date))) {
        if (left <= 0) break;
        const cut = Math.min(p.rest, left);
        cleared.set(p.id, p.rest - cut);
        left -= cut;
      }
      const studentLabel = `${student.firstName} ${student.lastName}`.trim();
      const receipt: Payment = {
      ...authorStamp(),
        id: uid("pay"),
        studentId,
        seancesPurchased: 0,
        unitPrice: 0,
        grossTotal: settled,
        netTotal: settled,
        amountPaid: settled,
        rest: 0,
        type: "debt_payment",
        paidFrom: "school_cash",
        date: now,
        description:
          registration > 0
            ? `${label} — restes et frais d'inscription`
            : `${label} — restes d'anciens paiements`,
      };
      set((state) => ({
        payments: [
          ...state.payments.map((p) =>
            cleared.has(p.id) ? { ...p, rest: cleared.get(p.id)! } : p,
          ),
          receipt,
        ],
        // La même règle que pour les cartes : ce que le club a avancé reste dû
        // par la famille, et un frais le porte tant qu'il n'est pas remboursé.
        studentCharges: [
          ...state.studentCharges,
          {
            id: uid("chg"),
            studentId,
            name:
              registration > 0
                ? `${label} — restes et frais d'inscription`
                : `${label} — restes d'anciens paiements`,
            amount: settled,
            description:
              "Réglé par la caisse du club pour débloquer la part de l'entraîneur : " +
              "la famille doit cette somme au club.",
            date: dateKey(new Date()),
            origin: "school_advance" as const,
            sourcePaymentId: receipt.id,
            paidAmount: 0,
            paid: false,
            createdAt: now,
          },
        ],
        students: state.students.map((st) =>
          st.id === studentId && registration > 0
            ? { ...st, registrationDue: Math.max(0, (st.registrationDue ?? 0) - registration) }
            : st,
        ),
        cash: [
          ...state.cash,
          {
            ...authorStamp(),
            id: studentPaymentCashId(receipt.id),
            type: "student_payment" as const,
            amount: settled,
            date: now,
            description: `Dette de ${studentLabel} réglée par le club`,
          },
          {
            ...authorStamp(),
            id: studentPaymentCashId(receipt.id, "club"),
            type: "student_debt" as const,
            amount: -settled,
            date: now,
            description: `Caisse club → dette de ${studentLabel} (${label})`,
          },
        ],
      }));
    }

    return { ok: true, amount: total, rows: rows.length + (rests + registration > 0 ? 1 : 0) };
  },

  /**
   * La cotisation d'un fils d'entraîneur, réglée depuis la feuille de présence
   * du groupe. Voir la description de l'action : soit la famille paie au
   * guichet (l'argent entre en caisse, rien n'est retenu au père), soit le
   * montant est PORTÉ sur le salaire du père — l'enfant est soldé tout de
   * suite, et la retenue attend la prochaine paie.
   */
  payTeacherChild: async ({ studentId, subscriptionId, monthCode, amount, source, description }) => {
    const db = get();
    const student = db.students.find((s) => s.id === studentId);
    if (!student) return { ok: false, messageKey: "student.notFound" };

    const due = Math.max(0, Math.round(amount || 0));
    if (due <= 0) return { ok: false, messageKey: "debt.nothingDue" };

    // Porter la somme sur un père suppose qu'il y en ait un : sans entraîneur
    // père désigné, la retenue n'aurait personne à qui être présentée.
    const teacherId = student.teacherFatherId;
    if (source === "teacher_debt" && !teacherId) {
      return { ok: false, messageKey: "student.noTeacherFather" };
    }

    const sub = db.subscriptions.find((x) => x.id === subscriptionId);
    const ses = sub && db.sessions.find((x) => x.id === sub.sessionId);
    const label =
      (ses && (ses.title || MODULE_NAME(db, ses.moduleId))) || "Emploi du temps";
    const note =
      description?.trim() ||
      (source === "cash"
        ? `Versé par la famille au guichet (${carteShort(monthCode)})`
        : `Cotisation portée sur le salaire du père (${carteShort(monthCode)})`);

    const res = await get().addSold({
      studentId,
      subscriptionId,
      amount: due,
      monthCode,
      source,
      description: `${note} — ${label}`,
    });
    if (!res.ok) return { ok: false, messageKey: "payment.failed" };

    if (source === "cash" || !teacherId) {
      return { ok: true, paymentId: res.paymentId, balance: res.balance };
    }

    // La retenue en attente : le prochain règlement du père la lit, la déduit
    // de son net et la marque payée — donc jamais deux fois.
    const debt: TeacherChildDebt = {
      id: uid("tcd"),
      teacherId,
      studentId,
      subscriptionId,
      monthCode,
      label: `${student.firstName} ${student.lastName}`.trim() || "Enfant",
      amount: due,
      date: dateKey(new Date()),
      paid: false,
      createdAt: new Date().toISOString(),
    };
    set((state) => ({ teacherChildDebts: [...state.teacherChildDebts, debt] }));

    return { ok: true, paymentId: res.paymentId, debtId: debt.id, balance: res.balance };
  },

  /**
   * Supprimer un emploi du temps, c'est l'ARCHIVER : voir la description de
   * l'action. Rien n'est effacé — ni les présences, ni les soldes, ni les
   * paiements, ni les parts dues à l'entraîneur — et l'historique continue donc
   * de les nommer correctement.
   */
  // =========================================================================
  //  LES MODÈLES DE PÉRIODE, LES CARTES, LES CATÉGORIES DE PROGRAMME
  // =========================================================================

  savePeriodTemplate: async ({ id, name, startDate, endDate, description }) => {
    const label = (name ?? "").trim();
    if (!label) return { ok: false, messageKey: "period.nameRequired" };
    if (!startDate || !endDate) return { ok: false, messageKey: "period.datesRequired" };
    if (endDate < startDate) return { ok: false, messageKey: "period.datesReversed" };

    const db = get();
    const existing = id ? db.periodTemplates.find((x) => x.id === id) : undefined;
    const row: PeriodTemplate = {
      ...authorStamp(),
      ...(existing ?? {}),
      id: existing?.id ?? id ?? uid("per"),
      name: label,
      startDate,
      endDate,
      description: description?.trim() || undefined,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    set((state) => ({
      periodTemplates: existing
        ? state.periodTemplates.map((x) => (x.id === row.id ? row : x))
        : [...state.periodTemplates, row],
    }));
    return { ok: true, id: row.id };
  },

  deletePeriodTemplate: async (id) => {
    const db = get();
    if (!db.periodTemplates.some((x) => x.id === id)) return { ok: false };
    // Un modèle n'est que deux dates nommées : rien d'autre ne part avec lui.
    set((state) => ({ periodTemplates: state.periodTemplates.filter((x) => x.id !== id) }));
    return { ok: true };
  },

  setFirstCarteStart: async (sessionId, startDate) => {
    const db = get();
    const carte = db.emploiCartes.find((c) => c.sessionId === sessionId && c.index === 1);
    if (!carte) return { ok: false };
    // Une carte DÉJÀ COMMENCÉE tient sa date des présences : la réécrire ferait
    // mentir l'historique.
    if (carte.startDate) return { ok: true, id: carte.id };
    const day = startDate || carte.plannedStartDate;
    if (day === carte.plannedStartDate) return { ok: true, id: carte.id };
    set((state) => ({
      emploiCartes: state.emploiCartes.map((c) =>
        c.id === carte.id ? { ...c, plannedStartDate: day } : c,
      ),
    }));
    return { ok: true, id: carte.id };
  },

  /**
   * LE MOTEUR DES CARTES — voir la description de l'action sur l'interface.
   *
   * Il ne consulte RIEN d'autre que les emplois du temps, leurs tarifs et les
   * présences pointées. Pas de saison à ouvrir, pas de date de fin à
   * surveiller : une carte close ouvre la suivante, indéfiniment, tant que le
   * groupe s'entraîne.
   */
  syncCartes: async () => {
    const db = get();
    const today = dateKey(new Date());

    const patched = new Map<string, EmploiCarte>();
    const created: EmploiCarte[] = [];
    let closed = 0;

    for (const session of db.sessions) {
      const cartes = db.emploiCartes.filter((c) => c.sessionId === session.id);

      /**
       * LA PREMIÈRE CARTE NAÎT AVEC LE TARIF.
       *
       * Un créneau qui a un prix vend des cartes : il en a donc une, sans que
       * personne ait à la créer. Sa date de départ prévue est le jour de la
       * première présence déjà pointée s'il y en a une (le club a pu commencer
       * avant d'ouvrir cet écran), et aujourd'hui sinon.
       */
      if (cartes.length === 0) {
        if (!carriesCartes(db, session)) continue;
        const first = sessionSeances(db, session.id)[0]?.date;
        const sub = db.subscriptions.find((x) => x.sessionId === session.id && !x.archivedAt);
        created.push({
          ...authorStamp(),
          id: uid("crt"),
          sessionId: session.id,
          index: 1,
          code: "M1",
          size: Math.max(1, Math.round(cycleSizeOf(sub))),
          plannedStartDate: first ?? today,
          status: "planned",
          held: 0,
          createdAt: new Date().toISOString(),
        });
        continue;
      }

      const views = carteLayout(db, session.id);
      if (views.length === 0) continue;

      for (const v of views) {
        const carte = v.carte;
        const next: EmploiCarte = {
          ...carte,
          // LA DATE DE DÉPART EST CELLE DE LA PREMIÈRE PRÉSENCE, pas celle qui
          // avait été annoncée : une carte prévue le 20 et pointée pour la
          // première fois le 27 commence le 27.
          startDate: v.startDate,
          endDate: v.endDate,
          held: v.held,
          postponed: v.postponed.length > 0 ? v.postponed : undefined,
          status: v.complete ? "complete" : v.held > 0 ? "running" : "planned",
        };
        if (
          next.startDate !== carte.startDate ||
          next.endDate !== carte.endDate ||
          next.held !== carte.held ||
          next.status !== carte.status ||
          (next.postponed ?? []).join("|") !== (carte.postponed ?? []).join("|")
        ) {
          patched.set(carte.id, next);
          if (next.status === "complete" && carte.status !== "complete") closed += 1;
        }
      }

      /**
       * LA CARTE SUIVANTE — ouverte dès que la précédente est close, et jamais
       * avant. Un créneau archivé n'en ouvre plus : il a cessé de vendre.
       */
      const last = views[views.length - 1];
      if (!last.complete) continue;
      if (!carriesCartes(db, session)) continue;
      const already = db.emploiCartes.some(
        (c) => c.sessionId === session.id && c.index === last.carte.index + 1,
      );
      if (already) continue;
      const sub = db.subscriptions.find((x) => x.sessionId === session.id && !x.archivedAt);
      created.push({
        ...authorStamp(),
        id: uid("crt"),
        sessionId: session.id,
        index: last.carte.index + 1,
        code: `M${last.carte.index + 1}`,
        size: Math.max(1, Math.round(cycleSizeOf(sub))),
        // Elle s'ouvre sur le premier jour de créneau qui suit la dernière
        // séance — une intention, que le premier pointage remplacera par la
        // vraie date.
        plannedStartDate: nextSessionDay(session, last.endDate ?? today),
        status: "planned",
        held: 0,
        createdAt: new Date().toISOString(),
      });
    }

    if (patched.size === 0 && created.length === 0) {
      return { ok: true, opened: 0, closed: 0 };
    }

    set((state) => ({
      emploiCartes: [...state.emploiCartes.map((c) => patched.get(c.id) ?? c), ...created],
    }));

    return { ok: true, opened: created.length, closed };
  },

  saveProgramCategory: async ({ id, name, color }) => {
    const label = (name ?? "").trim();
    if (!label) return { ok: false, messageKey: "programCategory.nameRequired" };
    const db = get();
    const existing = id ? db.programCategories.find((c) => c.id === id) : undefined;
    // Deux catégories du même nom n'aident personne à retrouver quoi que ce
    // soit : on renvoie celle qui existe déjà plutôt que d'en poser une jumelle.
    const twin = db.programCategories.find(
      (c) => c.id !== existing?.id && c.name.trim().toLowerCase() === label.toLowerCase(),
    );
    if (twin) return { ok: true, id: twin.id };

    const row: ProgramCategory = {
      ...authorStamp(),
      ...(existing ?? {}),
      id: existing?.id ?? id ?? uid("pcat"),
      name: label,
      color: color?.trim() || existing?.color,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    set((state) => ({
      programCategories: existing
        ? state.programCategories.map((c) => (c.id === row.id ? row : c))
        : [...state.programCategories, row],
    }));
    return { ok: true, id: row.id };
  },

  deleteProgramCategory: async (id) => {
    const db = get();
    if (!db.programCategories.some((c) => c.id === id)) return { ok: false };
    const programs = db.groupSeances.filter((g) => g.categoryId === id).length;
    set((state) => ({
      programCategories: state.programCategories.filter((c) => c.id !== id),
      // Les programmes SURVIVENT : ils perdent leur nature et se rangent sous
      // « Sans catégorie ». Effacer une étiquette n'efface pas ce qu'elle
      // étiquetait.
      groupSeances: state.groupSeances.map((g) =>
        g.categoryId === id ? { ...g, categoryId: undefined } : g,
      ),
    }));
    return { ok: true, programs };
  },

  /**
   * LA MUTATION D'UN CHEVALIER - voir la description de l'action sur
   * l'interface. Trois gestes, dans cet ordre : on transporte le solde, on le
   * sort de l'ancien creneau, on l'inscrit sur le nouveau la ou en est le
   * groupe.
   */
  transferStudent: async ({
    studentId,
    fromSubscriptionId,
    toSubscriptionId,
    date,
    moveBalance = true,
    description,
  }) => {
    const db = get();
    const student = db.students.find((s) => s.id === studentId);
    if (!student) return { ok: false, messageKey: "student.notFound" };
    if (fromSubscriptionId === toSubscriptionId) {
      return { ok: false, messageKey: "transfer.sameEmploi" };
    }
    if (!student.subscriptionIds.includes(fromSubscriptionId)) {
      return { ok: false, messageKey: "transfer.notEnrolled" };
    }
    const from = db.subscriptions.find((x) => x.id === fromSubscriptionId);
    const to = db.subscriptions.find((x) => x.id === toSubscriptionId);
    if (!from || !to) return { ok: false, messageKey: "transfer.unknownEmploi" };
    if (to.archivedAt) return { ok: false, messageKey: "transfer.archived" };

    const day = date || dateKey(new Date());
    const now = isoOn(day);
    const fromLabel = subscriptionTitleOf(db, fromSubscriptionId);
    const toLabel = subscriptionTitleOf(db, toSubscriptionId);
    const note = description?.trim();

    /**
     * CE QUI SUIT LE CHEVALIER : ce qui RESTE sur l'ancien creneau, et rien
     * d'autre. Un solde dans le rouge reste du la ou il a ete creuse - le
     * nouveau groupe n'a pas a heriter d'une dette qu'il n'a pas faite.
     */
    const balance = soldFor(db, studentId, fromSubscriptionId);
    const moved = moveBalance ? positiveMoney(balance) : 0;

    if (moved > 0) {
      const source = db.enrollments.find(
        (e) => e.studentId === studentId && e.subscriptionId === fromSubscriptionId,
      );
      /**
       * DEUX LIGNES QUI SE FONT FACE, ET AUCUN MOUVEMENT DE CAISSE.
       *
       * L'argent n'entre ni ne sort : il change de case. On ecrit donc un
       * RETRAIT sur l'ancien emploi (montant negatif) et un VERSEMENT sur le
       * nouveau, tous deux marques `transfer`, pour que l'historique du
       * chevalier raconte le deplacement au lieu d'inventer une recette.
       */
      const out: Payment = {
        ...authorStamp(),
        id: uid("pay"),
        studentId,
        enrollmentId: source?.id,
        subscriptionId: fromSubscriptionId,
        monthCode: currentCycleCode(db, studentId, fromSubscriptionId),
        seancesPurchased: 0,
        unitPrice: 0,
        grossTotal: -moved,
        netTotal: -moved,
        amountPaid: -moved,
        rest: 0,
        type: "subscription_payment",
        paidFrom: "transfer",
        date: now,
        description: note
          ? `Transfert de solde vers ${toLabel} - ${note}`
          : `Solde transfere vers ${toLabel}`,
      };
      set((state) => ({
        payments: [...state.payments, out],
        enrollments: state.enrollments.map((e) =>
          e.id === source?.id
            ? { ...e, balance: money((e.balance ?? 0) - moved), paidSeances: e.consumedSeances }
            : e,
        ),
      }));
    }

    await get().unsubscribeStudent(studentId, fromSubscriptionId);
    const joined = await get().subscribeStudent({
      studentId,
      subscriptionId: toSubscriptionId,
      date: day,
    });

    if (moved > 0) {
      await get().addSold({
        studentId,
        subscriptionId: toSubscriptionId,
        amount: moved,
        monthCode: joined.monthCode,
        source: "transfer",
        date: day,
        description: note
          ? `Solde transfere depuis ${fromLabel} - ${note}`
          : `Solde transfere depuis ${fromLabel}`,
      });
    }

    return { ok: true, moved, monthCode: joined.monthCode, slotIndex: joined.slotIndex };
  },

  archiveSession: async (sessionId) => {
    const db = get();
    const session = db.sessions.find((s) => s.id === sessionId);
    if (!session) return { ok: false };

    const today = dateKey(new Date());
    const subIds = db.subscriptions
      .filter((sub) => sub.sessionId === sessionId)
      .map((sub) => sub.id);

    // Les chevaliers en sortent comme d'une désinscription ordinaire : leur fiche
    // garde le module, ses présences, ses paiements et son solde, datés du jour.
    let moved = 0;
    for (const subId of subIds) {
      for (const st of db.students.filter((x) => x.subscriptionIds.includes(subId))) {
        await get().unsubscribeStudent(st.id, subId);
        moved += 1;
      }
    }

    set((state) => ({
      sessions: state.sessions.map((s) =>
        s.id === sessionId ? { ...s, archivedAt: today } : s,
      ),
      subscriptions: state.subscriptions.map((sub) =>
        sub.sessionId === sessionId ? { ...sub, archivedAt: today } : sub,
      ),
    }));

    return { ok: true, students: moved, subscriptions: subIds.length };
  },

  /**
   * RETIRER UNE PRÉSENCE DEPUIS LA FICHE DU CHEVALIER — exactement ce que fait
   * « Retirer » sur la feuille de présence : la ligne part, la séance cesse
   * d'être consommée, et ce qu'elle avait débité revient sur le solde au dinar
   * près. Une séance annulée n'avait rien coûté : rien ne revient.
   */
  cancelAttendance: async (attendanceId) => {
    const db = get();
    const att = db.attendance.find((a) => a.id === attendanceId);
    if (!att) return { ok: false, messageKey: "attendance.notFound" };
    const session = db.sessions.find((s) => s.id === att.sessionId);
    const sub = db.subscriptions.find((x) => x.sessionId === att.sessionId);
    const billable = consumesSeance(att) && (att.amountDeducted || 0) > 0;

    const res = await get().setPresence({
      studentId: att.studentId,
      sessionId: att.sessionId,
      date: dateKey(att.timestamp),
      slot: att.slot ?? 0,
      status: null,
    });
    if (!res.ok) return { ok: false, messageKey: res.messageKey };

    const after = sub
      ? get().enrollments.find((e) => e.studentId === att.studentId && e.subscriptionId === sub.id)
      : undefined;
    return {
      ok: true,
      refunded: billable ? 1 : 0,
      remaining: after ? Math.max(0, after.paidSeances - after.consumedSeances) : undefined,
      moduleName: session ? MODULE_NAME(db, session.moduleId) : undefined,
      messageKey: "attendance.cancelled",
    };
  },

  /**
   * CORRIGER UNE PRÉSENCE — son état, son jour, ou le prix qu'elle a coûté.
   *
   * Le solde bouge EXACTEMENT de la différence : passer une présence à
   * « annulée » rend son prix, ramener une annulée à « présent » ou « absent »
   * le reprend, et corriger le prix débité de 625 à 500 rend 125. Sans cela,
   * la ligne disait une chose et le solde en disait une autre.
   */
  updateAttendance: async (attendanceId, fields) => {
    const db = get();
    const att = db.attendance.find((a) => a.id === attendanceId);
    if (!att) return { ok: false, messageKey: "attendance.notFound" };
    const session = db.sessions.find((s) => s.id === att.sessionId);
    const student = db.students.find((s) => s.id === att.studentId);
    const sub = db.subscriptions.find((x) => x.sessionId === att.sessionId);
    const enrollment = sub
      ? db.enrollments.find((e) => e.studentId === att.studentId && e.subscriptionId === sub.id)
      : undefined;

    const status = fields.status ?? att.status;
    const occurred = fields.occurredAt ?? att.timestamp;
    const oldDate = dateKey(att.timestamp);
    const newDate = dateKey(occurred);
    const slot = att.slot ?? 0;

    // One presence per student / timing / day / séance of the day.
    const clash = db.attendance.find(
      (a) =>
        a.id !== attendanceId &&
        a.studentId === att.studentId &&
        a.sessionId === att.sessionId &&
        dateKey(a.timestamp) === newDate &&
        (a.slot ?? 0) === slot,
    );
    if (clash) return { ok: false, messageKey: "attendance.duplicateDay" };

    // Ce que la ligne coûtait, et ce qu'elle coûte une fois corrigée.
    const wasBillable = consumesSeance(att);
    const oldCharge = wasBillable ? money(att.amountDeducted || 0) : 0;
    const cancelled = status === "cancelled";
    // Une annulée qui redevient une séance tenue reprend le prix de SA séance,
    // à moins que la réception n'en tape un autre.
    const ownPrice = sub
      ? netPriceFor(
          studentListPrice(student, sub, session?.openPrice ?? 0),
          enrollment?.discount ?? (student ? student.subscriptionDiscounts?.[sub.id] : undefined),
        )
      : 0;
    const typed = fields.amount !== undefined ? positiveMoney(fields.amount) : undefined;
    const amount = cancelled
      ? 0
      : typed ?? (wasBillable ? money(att.amountDeducted || 0) : ownPrice);
    const newCharge = cancelled ? 0 : amount;
    const delta = money(oldCharge - newCharge);
    const seanceDelta = (cancelled ? 0 : 1) - (wasBillable ? 1 : 0);

    set((state) => ({
      attendance: state.attendance.map((a) =>
        a.id === attendanceId
          ? {
              ...a,
              status,
              timestamp: occurred,
              amountDeducted: amount,
              noCharge: cancelled || undefined,
            }
          : a,
      ),
      enrollments:
        enrollment && (delta !== 0 || seanceDelta !== 0)
          ? state.enrollments.map((e) =>
              e.id === enrollment.id
                ? {
                    ...e,
                    consumedSeances: Math.max(0, e.consumedSeances + seanceDelta),
                    balance: money((e.balance ?? 0) + delta),
                  }
                : e,
            )
          : state.enrollments,
      // Une séance annulée ne paie personne : sa part entraîneur non réglée part
      // avec elle. Sinon, la part suit le nouveau prix.
      unpaidTeacher: state.unpaidTeacher
        .filter(
          (u) =>
            !(
              cancelled &&
              u.studentId === att.studentId &&
              u.sessionId === att.sessionId &&
              !u.paid &&
              dateKey(u.date) === oldDate &&
              (u.slot ?? 0) === slot
            ),
        )
        .map((u) => {
          if (
            u.studentId !== att.studentId ||
            u.sessionId !== att.sessionId ||
            u.paid ||
            dateKey(u.date) !== oldDate ||
            (u.slot ?? 0) !== slot
          ) {
            return u;
          }
          const teacher = state.teachers.find((t) => t.id === u.teacherId);
          if (!teacher || teacher.paymentType !== "percentage") return { ...u, date: occurred };
          return {
            ...u,
            amount: money((amount * (teacher.percentage ?? 0)) / 100),
            date: occurred,
          };
        }),
    }));

    void get().syncCartes();

    return {
      ok: true,
      cost: amount,
      status,
      refunded: delta > 0 ? 1 : 0,
      messageKey: "attendance.updated",
    };
  },

  // Removing a weekly-absence charge gives its séance back.
  deleteAbsencePenalty: async (penaltyId) => {
    const db = get();
    const pen = db.absencePenalties.find((p) => p.id === penaltyId);
    if (!pen) return { ok: false, messageKey: "absence.notFound" };

    const enrollment = db.enrollments.find(
      (e) => e.studentId === pen.studentId && e.subscriptionId === pen.subscriptionId,
    );

    set((state) => ({
      absencePenalties: state.absencePenalties.filter((p) => p.id !== penaltyId),
      enrollments: enrollment
        ? state.enrollments.map((e) =>
            e.id === enrollment.id
              ? { ...e, consumedSeances: Math.max(0, e.consumedSeances - 1) }
              : e,
          )
        : state.enrollments,
    }));

    return {
      ok: true,
      refunded: enrollment ? 1 : 0,
      remaining: enrollment
        ? enrollment.paidSeances - enrollment.consumedSeances + 1
        : undefined,
      messageKey: "absence.deleted",
    };
  },

  // One tariff per COURSE, not per group: every sibling timing gets the same
  // price so two groups of the same cours can never drift apart.
  setSubscriptionPrice: async (sessionId, price, opts) => {
    const db = get();
    const session = db.sessions.find((s) => s.id === sessionId);
    if (!session) return { ok: false };

    // CHAQUE EMPLOI DU TEMPS A SON PROPRE TARIF : deux groupes d'une même
    // catégorie (vendredi matin, vendredi soir) ne se partagent plus le prix.
    const ids = db.sessions.some((s) => s.id === sessionId) ? [sessionId] : [];
    // LE PRIX D'UNE SÉANCE GARDE SES DÉCIMALES : une carte à 4 000 DA sur 3
    // séances vaut 1 333,33 DA la séance, pas 1 333. Le même soin s'applique à
    // la part du club et à celle de l'entraîneur : arrondir chaque division
    // à l'entier faisait dériver la paie de quelques dinars par séance.
    const clean = positiveMoney(price || 0);
    const { levelPrice, periodMonths } = opts ?? {};
    // A monthly formula only exists once it holds séances; without them the
    // whole offer is dropped, so an old one never survives its removal.
    const monthlySeances = Math.max(0, Math.round(opts?.monthlySeances ?? 0)) || undefined;
    const monthlyPrice = monthlySeances
      ? positiveMoney(opts?.monthlyPrice ?? monthlySeances * clean)
      : undefined;
    // LE TRANSPORT SE PRÉLÈVE EN PREMIER : le club et l'entraîneur se partagent
    // ce qui reste une fois le bus payé.
    const transportMonthShare =
      monthlySeances && opts?.transportMonthShare != null
        ? Math.min(positiveMoney(opts.transportMonthShare), monthlyPrice ?? 0)
        : undefined;
    const shareable = positiveMoney((monthlyPrice ?? 0) - (transportMonthShare ?? 0));
    // The school/teacher split only means something on a monthly formula.
    const schoolMonthShare =
      monthlySeances && opts?.schoolMonthShare != null
        ? Math.min(positiveMoney(opts.schoolMonthShare), shareable)
        : undefined;
    const teacherPerSeance =
      monthlySeances && opts?.teacherPerSeance != null
        ? positiveMoney(opts.teacherPerSeance)
        : monthlySeances && monthlyPrice != null && schoolMonthShare != null
          // Sans valeur explicite, la part entraîneur d'une séance se déduit du
          // reste de la carte — décimales comprises.
          ? positiveMoney((shareable - schoolMonthShare) / monthlySeances)
          : undefined;
    /**
     * L'ENGAGEMENT SE RÈGLE À PART DU TARIF.
     *
     * Un club peut ouvrir un créneau sans en fixer le prix mais en réclamant
     * déjà la tenue, et inversement. La valeur n'est donc conditionnée à rien :
     * elle vaut ce qu'on a tapé, et 0 la retire.
     */
    const engagementFee = positiveMoney(opts?.engagementFee ?? 0) || undefined;
    const engagementDescription = engagementFee
      ? opts?.engagementDescription?.trim() || undefined
      : undefined;
    let created = 0;
    let updated = 0;
    const additions: Subscription[] = [];

    for (const id of ids) {
      if (db.subscriptions.some((s) => s.sessionId === id)) updated += 1;
      else {
        created += 1;
        additions.push({
          id: uid("sub"),
          sessionId: id,
          pricePerSession: clean,
          levelPrice,
          periodMonths,
          monthlySeances,
          monthlyPrice,
          transportMonthShare,
          schoolMonthShare,
          teacherPerSeance,
          engagementFee,
          engagementDescription,
        });
      }
    }

    set((state) => ({
      subscriptions: [
        ...state.subscriptions.map((s) =>
          ids.includes(s.sessionId)
            ? {
                ...s,
                // Redéfinir le tarif d'un cours archivé le remet en service.
                archivedAt: undefined,
                pricePerSession: clean,
                levelPrice,
                periodMonths,
                monthlySeances,
                monthlyPrice,
                transportMonthShare,
                schoolMonthShare,
                teacherPerSeance,
                engagementFee,
                engagementDescription,
              }
            : s,
        ),
        ...additions,
      ],
      sessions: session.isOpen
        ? state.sessions.map((s) => (s.id === sessionId ? { ...s, openPrice: clean } : s))
        : state.sessions,
    }));

    return { ok: true, created, updated, groups: created + updated };
  },

  deleteSubscriptionPrice: async (sessionId) => {
    const db = get();
    // CHAQUE EMPLOI DU TEMPS A SON PROPRE TARIF : deux groupes d'une même
    // catégorie (vendredi matin, vendredi soir) ne se partagent plus le prix.
    const ids = db.sessions.some((s) => s.id === sessionId) ? [sessionId] : [];
    const doomed = db.subscriptions.filter((s) => ids.includes(s.sessionId) && !s.archivedAt);
    const doomedIds = new Set(doomed.map((s) => s.id));
    if (doomedIds.size === 0) return { ok: true, deleted: 0 };

    const today = dateKey(new Date());
    // Les chevaliers en sortent comme d'une désinscription : leur fiche garde le
    // module, ses présences, ses paiements et son solde, datés du jour.
    for (const subId of doomedIds) {
      for (const st of db.students.filter((x) => x.subscriptionIds.includes(subId))) {
        await get().unsubscribeStudent(st.id, subId);
      }
    }

    set((state) => ({
      // Le tarif est archivé, jamais effacé : l'effacer emporterait les
      // inscriptions — donc les soldes — et laisserait les paiements encaissés
      // dessus sans nom sur les écrans d'historique.
      subscriptions: state.subscriptions.map((s) =>
        doomedIds.has(s.id) ? { ...s, archivedAt: today } : s,
      ),
    }));

    return { ok: true, deleted: doomed.length };
  },

  fetchFreePeriodStats: async () => {
    const db = get();
    return db.freePeriods.map((fp) => {
      const rows = db.attendance.filter((a) => a.freePeriodId === fp.id);
      return {
        id: fp.id,
        presences: rows.length,
        students: new Set(rows.map((a) => a.studentId)).size,
        waived: rows.reduce((s, a) => s + (a.waivedAmount ?? 0), 0),
      };
    });
  },

  // Automatic weekly-absence billing: one charge per module the student did not
  // attend for a whole window. It costs ONE SÉANCE — the same currency a
  // presence costs — never money. Idempotent (a written penalty anchors the
  // next window) and throttled to once per day.
  processWeeklyAbsences: async () => {
    const db = get();
    const today = dateKey(new Date());
    if (!(db.school.absencePenaltyEnabled ?? true)) {
      return { ok: true, charged: 0, students: 0 };
    }
    if (lastAbsenceRun && lastAbsenceRun >= today) {
      return { ok: true, charged: 0, students: 0 };
    }
    lastAbsenceRun = today;

    const floor = db.school.absencePenaltySince ?? today;
    const startDow = db.school.absenceWeekStartDay ?? 5;
    const MAX_WINDOWS = 8;

    const penalties: AbsencePenalty[] = [];
    /** séances burnt per enrollment id, so several windows in a row stack up */
    const burnt = new Map<string, number>();
    const touched = new Set<string>();

    for (const student of db.students) {
      for (const enr of enrollmentsOf(db, student)) {
        const sub = db.subscriptions.find((s) => s.id === enr.subscriptionId);
        if (!sub || (sub.pricePerSession ?? 0) <= 0) continue;
        // Nothing to take from a student without a séance-counted inscription.
        if (!enr.enrollmentId) continue;
        // An inscription that ran out of TIME is closed: what was left on it is
        // already lost, so no absence can be billed on it any more.
        if (enr.expiryDate && enr.expiryDate < today) continue;

        const rule = db.moduleAbsenceRules.find((r) => r.moduleId === enr.session.moduleId);
        if (rule && !rule.enabled) continue;
        const windowDays = Math.max(rule?.daysWindow ?? 7, 1);
        const aligned = windowDays === 7;

        const cost = isFreeSub(student, enr.subscriptionId) ? 0 : enr.price;
        if (cost <= 0) continue;

        const attended = db.attendance.filter((a) => {
          const se = db.sessions.find((s) => s.id === a.sessionId);
          return (
            a.studentId === student.id &&
            se?.moduleId === enr.session.moduleId &&
            se?.classId === enr.session.classId &&
            (a.status === "present" || a.status === "late")
          );
        });
        const lastAtt = attended.map((a) => dateKey(a.timestamp)).sort().slice(-1)[0];
        const lastPen = db.absencePenalties
          .filter(
            (p) => p.studentId === student.id && p.subscriptionId === enr.subscriptionId,
          )
          .map((p) => p.periodEnd)
          .sort()
          .slice(-1)[0];

        let anchor: string;
        if (aligned) {
          anchor = weekAnchor(maxKey(floor, enr.startDate, floor), startDow);
          if (lastPen) {
            let penAnchor = weekAnchor(lastPen, startDow);
            if (penAnchor < lastPen) penAnchor = addDays(penAnchor, windowDays);
            anchor = maxKey(anchor, penAnchor);
          }
          anchor = maxKey(anchor, addDays(weekAnchor(today, startDow), -MAX_WINDOWS * windowDays));
        } else {
          anchor = maxKey(floor, enr.startDate, lastAtt, lastPen);
        }

        for (let i = 0; i <= MAX_WINDOWS; i += 1) {
          let periodStart: string;
          let periodEnd: string;
          if (aligned) {
            periodStart = anchor;
            periodEnd = addDays(anchor, windowDays);
            if (periodEnd > today) break;
          } else {
            periodStart = addDays(anchor, 1);
            periodEnd = addDays(anchor, windowDays);
            if (diffDays(anchor, today) < windowDays) break;
          }

          const startFloor = maxKey(floor, enr.startDate);
          if (periodEnd <= startFloor) {
            anchor = addDays(anchor, windowDays);
            continue;
          }

          if (
            enr.session.isOpen &&
            ((enr.session.periodEnd && enr.session.periodEnd < periodStart) ||
              (enr.session.periodStart && enr.session.periodStart > periodEnd))
          ) {
            anchor = addDays(anchor, windowDays);
            continue;
          }

          const offered = db.freePeriods.some(
            (fp) =>
              fp.active &&
              (fp.allClasses || fp.classIds.includes(enr.session.classId)) &&
              fp.startDate < periodEnd &&
              fp.endDate >= periodStart,
          );
          if (offered) {
            anchor = addDays(anchor, windowDays);
            continue;
          }

          const present = attended.some((a) => {
            const k = dateKey(a.timestamp);
            return k >= periodStart && k < periodEnd;
          });
          if (present) {
            anchor = addDays(anchor, windowDays);
            continue;
          }

          const already = burnt.get(enr.enrollmentId) ?? 0;
          burnt.set(enr.enrollmentId, already + 1);

          penalties.push({
            id: uid("pen"),
            studentId: student.id,
            subscriptionId: enr.subscriptionId,
            sessionId: enr.sessionId,
            moduleId: enr.session.moduleId,
            periodStart,
            periodEnd,
            amount: cost,
            remainingAfter: Math.max(0, enr.remaining - already - 1),
            createdAt: new Date().toISOString(),
          });
          touched.add(student.id);
          anchor = addDays(anchor, windowDays);
        }
      }
    }

    if (penalties.length === 0) return { ok: true, charged: 0, students: 0 };

    set((state) => ({
      absencePenalties: [...state.absencePenalties, ...penalties],
      enrollments: state.enrollments.map((e) =>
        burnt.has(e.id) ? { ...e, consumedSeances: e.consumedSeances + burnt.get(e.id)! } : e,
      ),
    }));

    return { ok: true, charged: penalties.length, students: touched.size };
  },

  settleTeacherPercentage: async (teacherId) => {
    const db = get();
    const teacher = db.teachers.find((t) => t.id === teacherId);
    if (!teacher) return { ok: false, messageKey: "pay.teacherNotFound" };

    // Dues of students who still owe money are withheld: the teacher is only
    // settled for students who have paid.
    const unpaid = db.unpaidTeacher.filter(
      (u) => u.teacherId === teacherId && !u.paid && !studentHasDebt(db, u.studentId),
    );
    const gross = unpaid.reduce((s, u) => s + u.amount, 0);
    const acomptes = db.acomptes
      .filter((a) => a.teacherId === teacherId)
      .reduce((s, a) => s + a.amount, 0);
    const absences = db.absences
      .filter((a) => a.teacherId === teacherId)
      .reduce((s, a) => s + a.cost, 0);
    const net = gross - acomptes - absences;

    if (net <= 0) {
      return { ok: false, messageKey: "pay.nothingDue", gross, acomptes, absences, net };
    }

    const settledIds = new Set(unpaid.map((u) => u.id));
    /**
     * UN RÈGLEMENT LAISSE TOUJOURS SA LIGNE DANS L'HISTORIQUE.
     *
     * Ce chemin-là ne posait qu'un mouvement de caisse : l'argent sortait, mais
     * l'écran « Historique des règlements » de la fiche entraîneur restait
     * vide — le règlement venait d'être fait et ne s'affichait nulle part. Il
     * écrit désormais son `teacher_payments`, exactement comme la paie carte par
     * carte, avec ses présences, son brut et ce qui a été retenu.
     */
    const paymentId = uid("tpy");
    const cashId = uid("csh");
    const paidAt = new Date().toISOString();
    const deductions: TeacherPaymentDeduction[] = [
      ...db.acomptes
        .filter((a) => a.teacherId === teacherId)
        .map((a) => ({
          id: a.id,
          kind: "acompte" as const,
          label: "Acompte",
          description: a.description,
          amount: a.amount,
          date: dateKey(a.date),
        })),
    ];

    set((state) => ({
      unpaidTeacher: state.unpaidTeacher.map((u) =>
        settledIds.has(u.id) ? { ...u, paid: true, paymentId } : u,
      ),
      acomptes: state.acomptes.filter((a) => a.teacherId !== teacherId),
      absences: state.absences.filter((a) => a.teacherId !== teacherId),
      teacherPayments: [
        ...state.teacherPayments,
        {
          id: paymentId,
          teacherId,
          amount: net,
          method: "percent",
          percentage: teacher.percentage,
          studentsCount: new Set(unpaid.map((u) => u.studentId)).size,
          sessionsCount: new Set(unpaid.map((u) => `${dateKey(u.date)}#${u.slot ?? 0}|${u.sessionId}`)).size,
          description:
            `Règlement au pourcentage — ${teacher.firstName} ${teacher.lastName}` +
            ` (${unpaid.length} présences)`,
          details: [],
          gross,
          expenses: [],
          acomptes: deductions,
          childCharges: [],
          childDebts: [],
          months: [],
          arrears: [],
          cashId,
          paidAt,
        },
      ],
      cash: [
        ...state.cash,
        {
          id: cashId,
          type: "teacher_payment",
          amount: -net,
          date: paidAt,
          description:
            `Règlement salaire au pourcentage - ${teacher.firstName} ${teacher.lastName}` +
            ` (${unpaid.length} présences, brut ${formatDA(gross)}, acomptes -${formatDA(acomptes)}, absences -${formatDA(absences)})`,
        },
      ],
    }));

    return { ok: true, net, gross, sessions: unpaid.length, acomptes, absences, paymentId };
  },

  // ---- Workers: badge + hourly settlement -----------------------------------
  scanWorkerCard: async (code) => {
    const db = get();
    const trimmed = code.trim();
    const worker = db.reception.find((w) => !!w.rfid && w.rfid === trimmed);
    if (!worker) return { ok: false, messageKey: "worker.notFound" };

    const now = new Date();
    const date = dateKey(now);
    const name = `${worker.firstName} ${worker.lastName}`;
    const shift = db.workerShifts.find((s) => s.workerId === worker.id && s.workDate === date);

    if (!shift) {
      const created: WorkerShift = {
        id: uid("wsh"),
        workerId: worker.id,
        workDate: date,
        startAt: now.toISOString(),
        minutes: 0,
        frozen: false,
        paid: false,
        createdAt: now.toISOString(),
      };
      set((state) => ({ workerShifts: [...state.workerShifts, created] }));
      return {
        ok: true,
        messageKey: "worker.clockIn",
        workerId: worker.id,
        workerName: name,
        date,
        startAt: created.startAt,
      };
    }

    if (shift.frozen) {
      return { ok: false, messageKey: "worker.frozen", workerId: worker.id, workerName: name, date };
    }

    if (!shift.startAt) {
      set((state) => ({
        workerShifts: state.workerShifts.map((s) =>
          s.id === shift.id ? { ...s, startAt: now.toISOString() } : s,
        ),
      }));
      return {
        ok: true,
        messageKey: "worker.clockIn",
        workerId: worker.id,
        workerName: name,
        date,
        startAt: now.toISOString(),
      };
    }

    if (shift.endAt) {
      return {
        ok: true,
        messageKey: "worker.alreadyClosed",
        workerId: worker.id,
        workerName: name,
        date,
        minutes: shift.minutes,
      };
    }

    const minutes = Math.max(
      0,
      Math.round((now.getTime() - new Date(shift.startAt).getTime()) / 60000),
    );
    set((state) => ({
      workerShifts: state.workerShifts.map((s) =>
        s.id === shift.id ? { ...s, endAt: now.toISOString(), minutes } : s,
      ),
    }));
    return {
      ok: true,
      messageKey: "worker.clockOut",
      workerId: worker.id,
      workerName: name,
      date,
      minutes,
    };
  },

  freezeOpenWorkerShifts: async () => {
    const db = get();
    const today = dateKey(new Date());
    const doomed = db.workerShifts.filter(
      (s) => !s.endAt && s.startAt && !s.frozen && s.workDate < today,
    );
    if (doomed.length === 0) return { ok: true, frozen: 0 };
    const ids = new Set(doomed.map((s) => s.id));
    set((state) => ({
      workerShifts: state.workerShifts.map((s) =>
        ids.has(s.id) ? { ...s, frozen: true, minutes: 0 } : s,
      ),
    }));
    return { ok: true, frozen: doomed.length };
  },

  payWorker: async ({
    workerId,
    periodKeys = [],
    shiftIds = [],
    gross,
    acompteIds = [],
    absenceIds = [],
    amount,
    date,
    description,
  }) => {
    const db = get();
    const worker = db.reception.find((w) => w.id === workerId);
    if (!worker) return { ok: false, messageKey: "worker.notFound" };

    // Les journées pointées : uniquement celles qui sont réellement réglables —
    // complètes, non gelées, pas déjà payées.
    const shiftSet = new Set(shiftIds);
    const shifts = db.workerShifts.filter(
      (x) => x.workerId === workerId && shiftSet.has(x.id) && !x.paid && !x.frozen && !!x.endAt,
    );
    const minutes = shifts.reduce((sum, x) => sum + x.minutes, 0);

    // Les retenues : elles ne sont plus EFFACÉES, elles sont marquées payées —
    // l'historique du travailleur garde donc trace de chaque avance consentie.
    const acompteSet = new Set(acompteIds);
    const takenAcomptes = db.workerAcomptes.filter(
      (a) => a.workerId === workerId && acompteSet.has(a.id) && !a.paid,
    );
    const absenceSet = new Set(absenceIds);
    const takenAbsences = db.workerAbsences.filter(
      (a) => a.workerId === workerId && absenceSet.has(a.id) && !a.paid,
    );

    const acomptesTotal = money(takenAcomptes.reduce((sum, a) => sum + a.amount, 0));
    const absencesTotal = money(takenAbsences.reduce((sum, a) => sum + a.cost, 0));
    const net = money(gross - acomptesTotal - absencesTotal);
    const paid = money(Math.max(0, amount));

    if (
      periodKeys.length === 0 &&
      shifts.length === 0 &&
      takenAcomptes.length === 0 &&
      takenAbsences.length === 0 &&
      paid <= 0
    ) {
      return { ok: false, messageKey: "worker.nothingDue" };
    }

    const paymentId = uid("wpy");
    const cashId = uid("csh");
    const day = date?.slice(0, 10) || dateKey(new Date());
    const isoDate = `${day}T${new Date().toISOString().substring(11)}`;
    const label =
      description?.trim() || `Rémunération ${worker.firstName} ${worker.lastName}`.trim();

    const payment: WorkerPayment = {
      ...authorStamp(),
      id: paymentId,
      workerId,
      kind: worker.paymentType,
      periodKeys,
      shiftIds: shifts.map((x) => x.id),
      gross: money(gross),
      acomptes: acomptesTotal,
      absences: absencesTotal,
      net,
      amount: paid,
      date: day,
      description: description?.trim() || undefined,
      cashId,
      createdAt: new Date().toISOString(),
    };

    const shiftDone = new Set(shifts.map((x) => x.id));
    const acompteDone = new Set(takenAcomptes.map((a) => a.id));
    const absenceDone = new Set(takenAbsences.map((a) => a.id));

    set((state) => ({
      workerPayments: [...state.workerPayments, payment],
      workerShifts: state.workerShifts.map((x) =>
        shiftDone.has(x.id) ? { ...x, paid: true, paymentId } : x,
      ),
      workerAcomptes: state.workerAcomptes.map((a) =>
        acompteDone.has(a.id) ? { ...a, paid: true, paymentId } : a,
      ),
      workerAbsences: state.workerAbsences.map((a) =>
        absenceDone.has(a.id) ? { ...a, paid: true, paymentId } : a,
      ),
      cash:
        paid > 0
          ? [
              ...state.cash,
              {
                ...authorStamp(),
                id: cashId,
                type: "teacher_payment" as const,
                amount: -paid,
                date: isoDate,
                description: label,
              },
            ]
          : state.cash,
    }));

    return { ok: true, paymentId, net, days: shifts.length, minutes };
  },

  updateWorkerPayment: async (id, fields) => {
    const db = get();
    const row = db.workerPayments.find((p) => p.id === id);
    if (!row) return { ok: false };

    const amount = fields.amount === undefined ? row.amount : money(Math.max(0, fields.amount));
    const day = fields.date?.slice(0, 10) || row.date;
    const description =
      fields.description === undefined ? row.description : fields.description.trim() || undefined;

    set((state) => ({
      workerPayments: state.workerPayments.map((p) =>
        p.id === id ? { ...p, amount, date: day, description } : p,
      ),
      // Le mouvement de caisse suit le règlement : le solde reste juste, et le
      // journal ne raconte pas une autre histoire que la fiche.
      cash: state.cash.map((c) =>
        c.id === row.cashId
          ? {
              ...c,
              amount: -amount,
              date: `${day}T${c.date.substring(11) || "12:00:00.000Z"}`,
              description: description || c.description,
            }
          : c,
      ),
    }));
    return { ok: true };
  },

  deleteWorkerPayment: async (id) => {
    const db = get();
    const row = db.workerPayments.find((p) => p.id === id);
    if (!row) return { ok: false };

    set((state) => ({
      workerPayments: state.workerPayments.filter((p) => p.id !== id),
      cash: state.cash.filter((c) => c.id !== row.cashId),
      // Tout ce que le règlement avait soldé redevient dû, exactement comme
      // avant qu'il ne soit versé.
      workerShifts: state.workerShifts.map((x) =>
        x.paymentId === id ? { ...x, paid: false, paymentId: undefined } : x,
      ),
      workerAcomptes: state.workerAcomptes.map((a) =>
        a.paymentId === id ? { ...a, paid: false, paymentId: undefined } : a,
      ),
      workerAbsences: state.workerAbsences.map((a) =>
        a.paymentId === id ? { ...a, paid: false, paymentId: undefined } : a,
      ),
    }));
    return { ok: true };
  },

  payTeacherSessions: async ({
    teacherId,
    keys,
    dueIds,
    passagerIds,
    amount,
    gross,
    method,
    percentage,
    details,
    months,
    description,
    expenseIds,
    acompteIds,
    childCharges,
    childDebtIds,
    arrearDueIds,
    arrears,
    board,
  }) => {
    const db = get();
    const teacher = db.teachers.find((t) => t.id === teacherId);
    if (!teacher) return { ok: false, messageKey: "pay.teacherNotFound" };

    const parsed = (keys ?? []).map((k) => {
      const [date, sessionId] = k.split("|");
      return { date, sessionId };
    });
    // A settlement now names the exact dues it closes, because a créneau can
    // hold two students living two different months. The old "whole créneau"
    // selection still works for anything that has not been migrated.
    const byId = Array.isArray(dueIds);
    // Les arriérés débloqués sont soldés par le MÊME règlement : ils suivent
    // donc le même chemin que les dues de la carte, tout en restant listés à part
    // sur la fiche de paie et dans l'historique.
    const dueIdSet = new Set([...(dueIds ?? []), ...(arrearDueIds ?? [])]);
    const passagerIdSet = new Set(passagerIds ?? []);

    /**
     * CE QUE LE RÈGLEMENT SOLDE VRAIMENT.
     *
     * Quand l'écran de paie NOMME les parts (`dueIds` / `arrearDueIds`), elles
     * font foi : il a déjà décidé, séance par séance, laquelle est payable —
     * une part n'est retenue que si LA SÉANCE QUI L'A PRODUITE n'est pas payée
     * sur CE carte de CET emploi du temps.
     *
     * Y superposer un « le chevalier doit-il quelque chose quelque part ? » global
     * était le bug : un enfant à jour sur ce groupe mais devant encore des
     * frais d'inscription — ou un arriéré rattrapé par un chevalier qui vit déjà
     * son carte suivante — voyait sa part cochée, payée en caisse… et jamais
     * marquée réglée. Elle revenait donc à chaque écran suivant, en double.
     *
     * L'ancienne sélection « par créneau » (`keys`) garde le garde-fou global :
     * elle, ne sait rien des cartes.
     */
    const settledDues = db.unpaidTeacher.filter(
      (u) =>
        u.teacherId === teacherId &&
        !u.paid &&
        (byId
          ? dueIdSet.has(u.id)
          : !studentHasDebt(db, u.studentId) &&
            parsed.some((p) => p.sessionId === u.sessionId && p.date === dateKey(u.date))),
    );
    const settledPassagers = db.independent.filter(
      (i) =>
        !i.studentId &&
        !i.teacherPaid &&
        (byId
          ? passagerIdSet.has(i.id)
          : parsed.some((p) => p.sessionId === i.sessionId && p.date === i.date)),
    );

    // How many dated séances the settlement actually covers.
    const covered = byId
      ? new Set([
          ...settledDues.map((u) => `${dateKey(u.date)}#${u.slot ?? 0}|${u.sessionId}`),
          ...settledPassagers.map((i) => `${i.date}#0|${i.sessionId}`),
        ]).size
      : parsed.filter(
          (p) =>
            settledDues.some((u) => u.sessionId === p.sessionId && dateKey(u.date) === p.date) ||
            settledPassagers.some((i) => i.sessionId === p.sessionId && i.date === p.date),
        ).length;

    const detailRows = (details ?? []) as Array<{ presents?: number }>;
    const studentsCount = detailRows.reduce((s, d) => s + (d.presents ?? 0), 0);

    const paymentId = uid("tpy");
    const cashId = uid("csh");
    const settledDueIds = new Set(settledDues.map((u) => u.id));
    const settledPassagerIds = new Set(settledPassagers.map((i) => i.id));
    const paidAmount = positiveMoney(amount);
    const paidAt = new Date().toISOString();

    // What is taken off the pay — each line settled here and only here.
    const clearedExpenses = db.teacherExpenses.filter(
      (e) => e.teacherId === teacherId && !e.paid && (expenseIds ?? []).includes(e.id),
    );
    const clearedAcomptes = db.acomptes.filter(
      (a) => a.teacherId === teacherId && !a.paid && (acompteIds ?? []).includes(a.id),
    );
    const expenseSnapshot: TeacherPaymentDeduction[] = clearedExpenses.map((e) => ({
      id: e.id,
      kind: "expense",
      label: e.name,
      description: e.description,
      amount: e.amount,
      date: e.date,
    }));
    const acompteSnapshot: TeacherPaymentDeduction[] = clearedAcomptes.map((a) => ({
      id: a.id,
      kind: "acompte",
      label: "Acompte",
      description: a.description,
      amount: a.amount,
      date: dateKey(a.date),
    }));
    const expenseIdSet = new Set(clearedExpenses.map((e) => e.id));
    const acompteIdSet = new Set(clearedAcomptes.map((a) => a.id));

    // Les cotisations déjà créditées aux enfants et portées sur ce salaire : ce
    // règlement les retient, et elles ne reviendront jamais sur le suivant.
    const clearedChildDebts = db.teacherChildDebts.filter(
      (d) => d.teacherId === teacherId && !d.paid && (childDebtIds ?? []).includes(d.id),
    );
    const childDebtSnapshot: TeacherPaymentDeduction[] = clearedChildDebts.map((d) => ({
      id: d.id,
      kind: "expense",
      label: `Cotisation — ${d.label}`,
      description: [d.monthCode, d.subscriptionId ? undefined : "hors emploi du temps"]
        .filter(Boolean)
        .join(" · "),
      amount: d.amount,
      date: d.date,
    }));
    const childDebtIdSet = new Set(clearedChildDebts.map((d) => d.id));

    set((state) => ({
      unpaidTeacher: state.unpaidTeacher.map((u) =>
        settledDueIds.has(u.id) ? { ...u, paid: true, paymentId } : u,
      ),
      independent: state.independent.map((i) =>
        settledPassagerIds.has(i.id) ? { ...i, teacherPaid: true } : i,
      ),
      teacherExpenses: state.teacherExpenses.map((e) =>
        expenseIdSet.has(e.id) ? { ...e, paid: true, paymentId } : e,
      ),
      acomptes: state.acomptes.map((a) =>
        acompteIdSet.has(a.id) ? { ...a, paid: true, paymentId } : a,
      ),
      teacherChildDebts: state.teacherChildDebts.map((d) =>
        childDebtIdSet.has(d.id) ? { ...d, paid: true, paymentId } : d,
      ),
      teacherPayments: [
        ...state.teacherPayments,
        {
          id: paymentId,
          teacherId,
          amount: paidAmount,
          method: method ?? "fixed",
          percentage,
          studentsCount,
          sessionsCount: covered,
          description:
            description?.trim() ||
            `Règlement séances ${teacher.firstName} ${teacher.lastName}`,
          details: (details ?? []) as TeacherPayment["details"],
          gross: positiveMoney(gross ?? paidAmount),
          expenses: expenseSnapshot,
          acomptes: acompteSnapshot,
          childCharges: childCharges ?? [],
          childDebts: childDebtSnapshot,
          months: months ?? [],
          arrears: arrears ?? [],
          board,
          cashId,
          paidAt,
        },
      ],
      cash: [
        ...state.cash,
        {
          id: cashId,
          type: "teacher_payment",
          amount: -paidAmount,
          date: paidAt,
          description: `Règlement séances ${teacher.firstName} ${teacher.lastName} (${covered} créneau(x))`,
        },
      ],
    }));

    // The children of a teacher-father are schooled on his pay: their soldes
    // are brought back to zero here, without any cash moving — the school is
    // paid by simply handing him less.
    for (const charge of childCharges ?? []) {
      for (const line of charge.lines) {
        if (line.amount <= 0) continue;
        await get().addSold({
          studentId: charge.studentId,
          subscriptionId: line.subscriptionId,
          amount: line.amount,
          monthCode: line.monthCode,
          source: "teacher_salary",
          description: `Réglé sur le salaire de ${teacher.firstName} ${teacher.lastName} (${carteShort(line.monthCode)})`,
        });
      }
    }

    return { ok: true, paymentId, sessions: covered };
  },

  /**
   * CORRIGER UN RÈGLEMENT — le net, la date, le libellé, et rien d'autre.
   *
   * Ce que le règlement a soldé n'est pas rejoué : rouvrir des présences à
   * l'occasion d'une faute de frappe ferait réapparaître une carte déjà payée.
   * Seul le mouvement de caisse suit le nouveau montant.
   */
  updateTeacherPayment: async (paymentId, fields) => {
    const db = get();
    const pay = db.teacherPayments.find((p) => p.id === paymentId);
    if (!pay) return { ok: false, messageKey: "pay.notFound" };

    const amount = fields.amount === undefined ? pay.amount : positiveMoney(fields.amount);
    const paidAt = fields.paidAt || pay.paidAt;
    const description = fields.description ?? pay.description;
    // Le mouvement de caisse du règlement : celui qu'il a nommé, sinon celui
    // que son montant et sa date désignent (les règlements d'avant la colonne).
    const cash =
      db.cash.find((c) => c.id === pay.cashId) ??
      db.cash.find(
        (c) =>
          c.type === "teacher_payment" &&
          c.amount === -pay.amount &&
          c.date.slice(0, 10) === pay.paidAt.slice(0, 10),
      );

    set((state) => ({
      teacherPayments: state.teacherPayments.map((p) =>
        p.id === paymentId ? { ...p, amount, paidAt, description, cashId: cash?.id ?? p.cashId } : p,
      ),
      cash: cash
        ? state.cash.map((c) =>
            c.id === cash.id ? { ...c, amount: -amount, date: paidAt, description } : c,
          )
        : state.cash,
    }));

    return { ok: true };
  },

  /**
   * ANNULER UN RÈGLEMENT — tout ce qu'il avait soldé redevient dû.
   *
   * Les présences repassent en attente, les dépenses, les acomptes et les
   * cotisations portées sur le père reviennent sur le prochain règlement, et le
   * mouvement de caisse qui l'avait payé s'en va avec lui.
   */
  deleteTeacherPayment: async (paymentId) => {
    const db = get();
    const pay = db.teacherPayments.find((p) => p.id === paymentId);
    if (!pay) return { ok: false, messageKey: "pay.notFound" };

    const expenseIds = new Set((pay.expenses ?? []).map((e) => e.id));
    const acompteIds = new Set((pay.acomptes ?? []).map((a) => a.id));
    const childDebtIds = new Set((pay.childDebts ?? []).map((d) => d.id));
    const cash =
      db.cash.find((c) => c.id === pay.cashId) ??
      db.cash.find(
        (c) =>
          c.type === "teacher_payment" &&
          c.amount === -pay.amount &&
          c.date.slice(0, 10) === pay.paidAt.slice(0, 10),
      );

    set((state) => ({
      teacherPayments: state.teacherPayments.filter((p) => p.id !== paymentId),
      // Les présences que ce règlement avait soldées redeviennent dues.
      unpaidTeacher: state.unpaidTeacher.map((u) =>
        u.paymentId === paymentId ? { ...u, paid: false, paymentId: undefined } : u,
      ),
      teacherExpenses: state.teacherExpenses.map((e) =>
        expenseIds.has(e.id) || e.paymentId === paymentId
          ? { ...e, paid: false, paymentId: undefined }
          : e,
      ),
      acomptes: state.acomptes.map((a) =>
        acompteIds.has(a.id) || a.paymentId === paymentId
          ? { ...a, paid: false, paymentId: undefined }
          : a,
      ),
      teacherChildDebts: state.teacherChildDebts.map((d) =>
        childDebtIds.has(d.id) || d.paymentId === paymentId
          ? { ...d, paid: false, paymentId: undefined }
          : d,
      ),
      cash: cash ? state.cash.filter((c) => c.id !== cash.id) : state.cash,
    }));

    return { ok: true, amount: pay.amount };
  },

  // ---- Séances: buying, owing, consuming ------------------------------------
  createEnrollmentPayment: async ({
    studentId,
    subscriptionId,
    seances,
    discountType,
    discountValue,
    amountPaid,
    startDate,
    expiryDate,
    description,
    plan,
    monthSeances,
    packagePrice,
  }) => {
    const db = get();
    const student = db.students.find((s) => s.id === studentId);
    const sub = db.subscriptions.find((s) => s.id === subscriptionId);
    if (!student || !sub) return { ok: false };

    // A month is bought whole: its pack of séances at its own price, whatever
    // the séance-by-séance boxes hold.
    const monthly = plan === "month";
    const packSeances = Math.max(0, Math.round(monthSeances ?? sub.monthlySeances ?? 0));
    const count = monthly ? packSeances : Math.max(0, Math.round(seances || 0));
    const discount: SubscriptionDiscount | undefined =
      discountType && (discountValue ?? 0) > 0
        ? { type: discountType, value: positiveMoney(discountValue!) }
        : undefined;

    const unitPrice = positiveMoney(sub.pricePerSession || 0);
    const grossTotal = monthly
      ? Math.max(
          0,
          money(packagePrice ?? sub.monthlyPrice ?? packSeances * unitPrice),
        )
      : unitPrice * count;
    // The remise applies to the whole basket, through the same helper the rest
    // of the app prices séances with — so what is charged is what was shown.
    const netTotal = netPriceFor(grossTotal, discount);
    const paid = positiveMoney(amountPaid || 0);
    const rest = Math.max(0, netTotal - paid);

    const existing = db.enrollments.find(
      (e) => e.studentId === studentId && e.subscriptionId === subscriptionId,
    );
    const enrollmentId = existing?.id ?? uid("enr");
    const now = new Date().toISOString();
    const today = dateKey(new Date());

    // Buying a month opens a NEW period: the counter restarts at the pack and
    // the séances left on the month that ends are not carried over — they
    // expired with it. Buying séances one by one simply tops the counter up.
    const enrollment: Enrollment = existing
      ? {
          ...existing,
          paidSeances: monthly ? count : existing.paidSeances + count,
          consumedSeances: monthly ? 0 : existing.consumedSeances,
          // What was handed over lands on the emploi's solde.
          balance: money((existing.balance ?? 0) + positiveMoney(amountPaid || 0)),
          discount: discount ?? existing.discount,
          startDate: startDate ?? existing.startDate,
          expiryDate: monthly ? expiryDate : expiryDate ?? existing.expiryDate,
          plan: plan ?? existing.plan,
          monthSeances: monthly ? count : existing.monthSeances,
        }
      : {
          id: enrollmentId,
          studentId,
          subscriptionId,
          paidSeances: count,
          consumedSeances: 0,
          balance: positiveMoney(amountPaid || 0),
          discount,
          startDate: startDate ?? today,
          expiryDate,
          plan,
          monthSeances: monthly ? count : undefined,
          createdAt: now,
        };

    const payment: Payment = {
      ...authorStamp(),
      id: uid("pay"),
      studentId,
      enrollmentId,
      subscriptionId,
      // Months belong to the emploi, so the money lands on the month this
      // student is currently walking through on it.
      monthCode: currentCycleCode(db, studentId, subscriptionId),
      seancesPurchased: count,
      unitPrice,
      grossTotal,
      discountType: discount?.type,
      discountValue: discount?.value,
      netTotal,
      amountPaid: paid,
      rest,
      type: "subscription_payment",
      plan,
      date: now,
      description,
    };

    set((state) => ({
      enrollments: existing
        ? state.enrollments.map((e) => (e.id === enrollmentId ? enrollment : e))
        : [...state.enrollments, enrollment],
      payments: [...state.payments, payment],
      // The student must stay enrolled on the module he just paid séances for,
      // otherwise the scanner would no longer match his card to that timing —
      // and his inscription dates must mirror the period he just bought.
      students: state.students.map((s) =>
        s.id === studentId
          ? {
              ...s,
              subscriptionIds: s.subscriptionIds.includes(subscriptionId)
                ? s.subscriptionIds
                : [...s.subscriptionIds, subscriptionId],
              subscriptionDates: {
                ...s.subscriptionDates,
                [subscriptionId]: {
                  ...s.subscriptionDates?.[subscriptionId],
                  subscribedAt: s.subscriptionDates?.[subscriptionId]?.subscribedAt ?? today,
                  startDate: enrollment.startDate,
                  expiryDate: enrollment.expiryDate,
                  plan: enrollment.plan,
                },
              },
            }
          : s,
      ),
      cash: paid > 0
        ? [
            ...state.cash,
            {
              ...authorStamp(),
              id: studentPaymentCashId(payment.id),
              type: "student_payment" as const,
              amount: paid,
              date: now,
              description: `Paiement séances ${student.firstName} ${student.lastName}`,
            },
          ]
        : state.cash,
    }));

    return { ok: true, enrollmentId, paymentId: payment.id, rest };
  },

  // Reception edited the inscription itself (formula, start, expiry). The money
  // already paid is untouched: only the period the séances live in moves.
  setEnrollmentPlan: async (studentId, subscriptionId, fields) => {
    const db = get();
    const row = db.enrollments.find(
      (e) => e.studentId === studentId && e.subscriptionId === subscriptionId,
    );
    if (!row) return { ok: true };

    set((state) => ({
      enrollments: state.enrollments.map((e) =>
        e.id === row.id
          ? {
              ...e,
              plan: fields.plan ?? e.plan,
              startDate: fields.startDate ?? e.startDate,
              // Passing the formula makes `expiryDate` authoritative: leaving it
              // out is how a module goes back to séance-by-séance, deadline-free.
              expiryDate: fields.plan ? fields.expiryDate : fields.expiryDate ?? e.expiryDate,
              monthSeances: fields.monthSeances ?? e.monthSeances,
            }
          : e,
      ),
    }));

    return { ok: true };
  },

  payStudentDebt: async (studentId, amount) => {
    const db = get();
    const student = db.students.find((s) => s.id === studentId);
    if (!student) return { ok: false };

    const owed = db.payments
      .filter((p) => p.studentId === studentId)
      .reduce((s, p) => s + p.rest, 0);
    const settled = Math.min(Math.max(0, Math.round(amount || 0)), Math.max(owed, 0));
    if (settled <= 0) return { ok: false, settled: 0, remainingDebt: Math.max(owed, 0) };

    // Oldest debts first, so the history reads chronologically.
    const order = db.payments
      .filter((p) => p.studentId === studentId && p.rest > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
    const reduced = new Map<string, number>();
    let left = settled;
    for (const p of order) {
      if (left <= 0) break;
      const take = Math.min(p.rest, left);
      reduced.set(p.id, p.rest - take);
      left -= take;
    }

    const now = new Date().toISOString();
    const receipt: Payment = {
      ...authorStamp(),
      id: uid("pay"),
      studentId,
      seancesPurchased: 0,
      unitPrice: 0,
      grossTotal: 0,
      netTotal: 0,
      amountPaid: settled,
      rest: 0,
      type: "debt_payment",
      date: now,
      description: "Règlement de dette",
    };

    set((state) => ({
      payments: [
        ...state.payments.map((p) => (reduced.has(p.id) ? { ...p, rest: reduced.get(p.id)! } : p)),
        receipt,
      ],
      cash: [
        ...state.cash,
        {
          ...authorStamp(),
          id: studentPaymentCashId(receipt.id),
          type: "student_payment" as const,
          amount: settled,
          date: now,
          description: `Règlement de dette ${student.firstName} ${student.lastName}`,
        },
      ],
    }));

    return { ok: true, settled, remainingDebt: Math.max(0, owed - settled) };
  },

  payMonthDebt: async (studentId, monthCode, amount, description) => {
    const db = get();
    const student = db.students.find((s) => s.id === studentId);
    if (!student) return { ok: false };

    // Only the unpaid remainders that fall in the requested school month.
    const monthOwed = db.payments
      .filter((p) => p.studentId === studentId && p.rest > 0 && (p.monthCode || "M1") === monthCode)
      .reduce((s, p) => s + p.rest, 0);
    const settled = Math.min(Math.max(0, Math.round(amount || 0)), Math.max(monthOwed, 0));
    if (settled <= 0) return { ok: false, settled: 0, remainingDebt: Math.max(monthOwed, 0) };

    const order = db.payments
      .filter((p) => p.studentId === studentId && p.rest > 0 && (p.monthCode || "M1") === monthCode)
      .sort((a, b) => a.date.localeCompare(b.date));
    const reduced = new Map<string, number>();
    let left = settled;
    for (const p of order) {
      if (left <= 0) break;
      const take = Math.min(p.rest, left);
      reduced.set(p.id, p.rest - take);
      left -= take;
    }

    const now = new Date().toISOString();
    const receipt: Payment = {
      ...authorStamp(),
      id: uid("pay"),
      studentId,
      seancesPurchased: 0,
      unitPrice: 0,
      grossTotal: 0,
      netTotal: 0,
      amountPaid: settled,
      rest: 0,
      type: "debt_payment",
      date: now,
      description: description?.trim() || `Règlement dette ${carteShort(monthCode)}`,
    };

    set((state) => ({
      payments: [
        ...state.payments.map((p) => (reduced.has(p.id) ? { ...p, rest: reduced.get(p.id)! } : p)),
        receipt,
      ],
      cash: [
        ...state.cash,
        {
          ...authorStamp(),
          id: studentPaymentCashId(receipt.id),
          type: "student_payment" as const,
          amount: settled,
          date: now,
          description: `Règlement dette ${carteShort(monthCode)} — ${student.firstName} ${student.lastName}`,
        },
      ],
    }));

    return { ok: true, settled, remainingDebt: Math.max(0, monthOwed - settled) };
  },

  consumeSeance: async (enrollmentId) => {
    const db = get();
    const enrollment = db.enrollments.find((e) => e.id === enrollmentId);
    if (!enrollment) return { ok: false };

    const before = enrollment.paidSeances - enrollment.consumedSeances;
    set((state) => ({
      enrollments: state.enrollments.map((e) =>
        e.id === enrollmentId ? { ...e, consumedSeances: e.consumedSeances + 1 } : e,
      ),
    }));

    return {
      ok: true,
      remaining: Math.max(0, before - 1),
      // Nothing was left to take: the séance still happened, it just needs
      // regularising at the desk.
      exhausted: before <= 0,
    };
  },

  subscribeStudent: async ({ studentId, subscriptionId, date, engagementOverride }) => {
    const db = get();
    const student = db.students.find((s) => s.id === studentId);
    const sub = db.subscriptions.find((s) => s.id === subscriptionId);
    if (!student || !sub) return { ok: false };

    const day = date || dateKey(new Date());
    const point = joinPointFor(db, subscriptionId, day, studentId);

    set((state) => ({
      students: state.students.map((st) =>
        st.id === studentId
          ? {
              ...st,
              subscriptionIds: st.subscriptionIds.includes(subscriptionId)
                ? st.subscriptionIds
                : [...st.subscriptionIds, subscriptionId],
              subscriptionDates: {
                ...st.subscriptionDates,
                [subscriptionId]: {
                  ...st.subscriptionDates?.[subscriptionId],
                  subscribedAt: st.subscriptionDates?.[subscriptionId]?.subscribedAt ?? day,
                  startDate: st.subscriptionDates?.[subscriptionId]?.startDate ?? day,
                  joinMonthCode: point.monthCode,
                  joinSlotIndex: point.slotIndex,
                  // He is back on the roster: the old leaving date is history
                  // no more.
                  unsubscribedAt: undefined,
                },
              },
            }
          : st,
      ),
    }));

    // Rejoindre un créneau, c'est s'y ENGAGER : le frais d'entrée de cet emploi
    // du temps est porté au compte du chevalier, une fois et une seule.
    await get().applyEngagementCharges(
      studentId,
      [subscriptionId],
      day,
      engagementOverride !== undefined ? { [subscriptionId]: engagementOverride } : undefined,
    );

    return { ok: true, monthCode: point.monthCode, slotIndex: point.slotIndex };
  },

  unsubscribeStudent: async (studentId, subscriptionId) => {
    const db = get();
    const student = db.students.find((s) => s.id === studentId);
    if (!student || !student.subscriptionIds.includes(subscriptionId)) return { ok: false };
    const balance = soldFor(db, studentId, subscriptionId);

    const leftOn = dateKey(new Date());

    set((state) => ({
      students: state.students.map((st) => {
        if (st.id !== studentId) return st;
        // The block is KEPT and simply dated: his présences, ses paiements et
        // son solde restent lisibles sur sa fiche, avec le jour de la sortie.
        // Re-registering him rewrites the join point and clears that date, so
        // he lands where the group stands THEN, not where it stood before.
        const dates = { ...(st.subscriptionDates ?? {}) };
        dates[subscriptionId] = { ...(dates[subscriptionId] ?? {}), unsubscribedAt: leftOn };
        return {
          ...st,
          subscriptionIds: st.subscriptionIds.filter((id) => id !== subscriptionId),
          subscriptionDates: dates,
        };
      }),
    }));

    return { ok: true, balance, leftOn };
  },

  deleteStudentPayment: async (paymentId) => {
    const db = get();
    const payment = db.payments.find((p) => p.id === paymentId);
    if (!payment) return { ok: false };
    // Un règlement de dette a effacé des restes à payer répartis sur plusieurs
    // achats, sans garder lesquels : le supprimer laisserait ces dettes
    // soldées pour rien. Il se corrige en réencaissant, pas en effaçant.
    if (payment.type === "debt_payment") return { ok: false, messageKey: "payment.debtLocked" };

    // Au centime près : un versement de 687,50 DA retiré ne doit pas reprendre
    // 688 DA au solde. Un transfert sortant (négatif) se retire aussi — le
    // solde de l'ancien emploi retrouve alors ce qui en était parti.
    const credit = money(payment.amountPaid || 0);
    const enrollment = db.enrollments.find(
      (e) =>
        e.studentId === payment.studentId &&
        (payment.enrollmentId ? e.id === payment.enrollmentId : e.subscriptionId === payment.subscriptionId),
    );
    // La ligne de caisse écrite avec lui : par son identifiant déduit, ou —
    // lignes d'avant ce lien — par le même horodatage et le même montant.
    const cashRow = credit > 0 ? cashRowForPayment(payment, db.cash) : undefined;
    // La sortie qui finançait une dette avancée par le club part avec lui.
    const clubRowId = studentPaymentCashId(payment.id, "club");
    const balanceAfter = money((enrollment?.balance ?? 0) - credit);

    set((state) => ({
      payments: state.payments.filter((p) => p.id !== paymentId),
      enrollments: enrollment
        ? state.enrollments.map((e) =>
            e.id === enrollment.id ? { ...e, balance: money((e.balance ?? 0) - credit) } : e,
          )
        : state.enrollments,
      cash: state.cash.filter((c) => c.id !== cashRow?.id && c.id !== clubRowId),
    }));

    return { ok: true, balance: balanceAfter, amount: credit };
  },

  updateStudentPayment: async (paymentId, fields) => {
    const db = get();
    const payment = db.payments.find((p) => p.id === paymentId);
    if (!payment) return { ok: false };
    if (payment.type === "debt_payment" && fields.amount !== undefined) {
      return { ok: false, messageKey: "payment.debtLocked" };
    }

    // Au centime près, comme partout ailleurs : arrondir à l'entier faisait
    // dériver le solde d'un demi-dinar à chaque correction.
    const before = positiveMoney(payment.amountPaid || 0);
    const after = fields.amount === undefined ? before : positiveMoney(fields.amount);
    const delta = money(after - before);
    const enrollment = db.enrollments.find(
      (e) =>
        e.studentId === payment.studentId &&
        (payment.enrollmentId ? e.id === payment.enrollmentId : e.subscriptionId === payment.subscriptionId),
    );
    const cashRow = cashRowForPayment({ ...payment, amountPaid: before }, db.cash);
    const nextDate = fields.date
      ? fields.date.length === 10
        ? `${fields.date}T${payment.date.slice(11) || "12:00:00.000Z"}`
        : new Date(fields.date).toISOString()
      : payment.date;

    const patched: Payment = {
      ...payment,
      amountPaid: after,
      // A purchase priced at its net total keeps its arithmetic straight: what
      // is not handed over is exactly what stays owed.
      rest: positiveMoney((payment.netTotal || after) - after),
      monthCode: fields.monthCode ?? payment.monthCode,
      description: fields.description ?? payment.description,
      date: nextDate,
    };

    set((state) => ({
      payments: state.payments.map((p) => (p.id === paymentId ? patched : p)),
      enrollments:
        enrollment && delta !== 0
          ? state.enrollments.map((e) =>
              e.id === enrollment.id ? { ...e, balance: money((e.balance ?? 0) + delta) } : e,
            )
          : state.enrollments,
      cash: cashRow
        ? state.cash.map((c) =>
            c.id === cashRow.id ? { ...c, amount: after, date: nextDate } : c,
          )
        : state.cash,
    }));

    return { ok: true, balance: money((enrollment?.balance ?? 0) + delta) };
  },

  // ---- Sorties libres de groupe --------------------------------------------
  saveGroupSeance: async (input) => {
    const db = get();
    /**
     * LES ENCADRANTS — un au minimum, plusieurs le plus souvent.
     *
     * `teacherIds` porte la liste complète ; `teacherId` garde le PREMIER,
     * la colonne historique que la caisse, les fiches et les rapports lisent
     * depuis toujours. Aucun de ces écrans n'a besoin de savoir qu'un
     * programme peut désormais en compter trois.
     */
    const trainers = [
      ...new Set([...(input.teacherIds ?? []), input.teacherId].filter(Boolean)),
    ].filter((id) => db.teachers.some((t) => t.id === id));
    if (trainers.length === 0) return { ok: false };
    const teacher = db.teachers.find((t) => t.id === trainers[0])!;

    const existing = db.groupSeances.find((g) => g.id === input.id);
    const totals = groupSeanceTotals(input);
    const when = input.date.length === 10 ? `${input.date}T12:00:00.000Z` : input.date;
    const label = input.title?.trim() || "Programme de groupe";

    const cashInId = existing?.cashInId ?? uid("csh");
    const cashOutId = existing?.cashOutId ?? uid("csh");
    const cashIn: CashTransaction = {
      ...authorStamp(),
      id: cashInId,
      type: "student_payment",
      amount: totals.total,
      date: when,
      description: `Programme de groupe : ${label} — ${totals.students} chevalier(s) × ${formatDA(totals.pricePerStudent)}`,
    };
    /**
     * LA SORTIE DE CAISSE — une seule ligne, quel que soit le nombre
     * d'encadrants. Le club verse le MÊME total ; c'est son partage entre eux
     * qui change, et il se lit sur chaque fiche de paie.
     */
    const others = trainers.length - 1;
    const cashOut: CashTransaction = {
      ...authorStamp(),
      id: cashOutId,
      type: "teacher_payment",
      amount: -totals.teacherTotal,
      date: when,
      description:
        `Programme de groupe : ${label} — ${teacher.firstName} ${teacher.lastName}` +
        (others > 0 ? ` et ${others} autre(s) encadrant(s)` : ""),
    };

    const row: GroupSeance = {
      ...authorStamp(),
      ...input,
      teacherId: trainers[0],
      teacherIds: trainers,
      workerIds: (input.workerIds ?? []).filter((id) =>
        db.reception.some((w) => w.id === id),
      ),
      title: label,
      studentsCount: totals.students,
      pricePerStudent: totals.pricePerStudent,
      schoolPerStudent: totals.schoolPerStudent,
      cashInId,
      cashOutId,
      createdAt: existing?.createdAt ?? input.createdAt ?? new Date().toISOString(),
    };

    set((state) => {
      // The two movements are rewritten in place: editing the séance can never
      // leave a stale amount behind in the caisse or in the rapports.
      const cash = state.cash.filter((c) => c.id !== cashInId && c.id !== cashOutId);
      cash.push(cashIn);
      if (totals.teacherTotal > 0) cash.push(cashOut);
      return {
        groupSeances: existing
          ? state.groupSeances.map((g) => (g.id === row.id ? row : g))
          : [...state.groupSeances, row],
        cash,
      };
    });

    return { ok: true, id: row.id };
  },

  createPassagerSeances: async ({
    sessionId,
    date,
    names,
    price,
    schoolShare,
    itemLabel,
    startTime,
    endTime,
    studentId,
  }) => {
    const db = get();
    const session = db.sessions.find((s) => s.id === sessionId);
    if (!session) return { ok: false };

    const split = independentTotals({ price, schoolShare });
    const times = sessionTimesOn(session, dayOfKey(date));
    const label =
      itemLabel?.trim() ||
      session.title?.trim() ||
      db.modules.find((m) => m.id === session.moduleId)?.name ||
      "Séance libre";
    // Un nom vide reste un passager : on n'oblige personne à inventer une
    // identité pour quelqu'un qui vient une fois.
    const list = (names.length > 0 ? names : [""]).map((n) => n.trim());
    const nowIso = new Date().toISOString();
    const when = date.length === 10 ? `${date}T12:00:00.000Z` : date;

    const rows: IndependentSession[] = list.map((name, i) => ({
      id: uid("ind"),
      studentId: studentId || undefined,
      passagerName: studentId ? undefined : name || "Passager",
      itemLabel: label,
      price: split.price,
      schoolShare: split.school,
      teacherId: session.teacherId,
      date,
      sessionId,
      startTime: startTime || times.startTime,
      endTime: endTime || times.endTime,
      createdAt: new Date(Date.parse(nowIso) + i).toISOString(),
      teacherPaid: false,
    }));

    const total = money(split.price * rows.length);
    const cashId = uid("csh");

    set((state) => ({
      independent: [...state.independent, ...rows],
      cash:
        total > 0
          ? [
              ...state.cash,
              {
                id: cashId,
                type: "student_payment",
                amount: total,
                date: when,
                description: `Séance libre : ${label} — ${rows.length} passager(s) × ${formatDA(
                  split.price,
                )}`,
              } satisfies CashTransaction,
            ]
          : state.cash,
    }));

    return {
      ok: true,
      ids: rows.map((r) => r.id),
      total,
      teacherTotal: money(split.teacher * rows.length),
    };
  },

  deleteGroupSeance: async (id) => {
    const db = get();
    const row = db.groupSeances.find((g) => g.id === id);
    if (!row) return { ok: false };
    set((state) => ({
      groupSeances: state.groupSeances.filter((g) => g.id !== id),
      cash: state.cash.filter((c) => c.id !== row.cashInId && c.id !== row.cashOutId),
    }));
    return { ok: true };
  },

  setStudentPassword: async (studentId, password) => {
    set((state) => ({
      studentCredentials: [
        ...state.studentCredentials.filter((c) => c.studentId !== studentId),
        { studentId, password, updatedAt: new Date().toISOString() },
      ],
    }));
  },

  setModuleAbsenceRule: async (moduleId, enabled, daysWindow = 7) => {
    set((state) => ({
      moduleAbsenceRules: [
        ...state.moduleAbsenceRules.filter((r) => r.moduleId !== moduleId),
        { moduleId, enabled, daysWindow },
      ],
    }));
  },

  // ---- La vitrine : formations, évènements et leurs inscrits ----------------
  saveFormation: async (input) => {
    const db = get();
    const label = (input.name ?? "").trim();
    if (!label) return { ok: false, messageKey: "formation.nameRequired" };
    if (!input.startDate || !input.endDate) {
      return { ok: false, messageKey: "formation.periodRequired" };
    }
    // Une période à l'envers ne se dessine pas : le calendrier de l'écran de
    // création n'aurait aucun jour à cocher, et le site afficherait une
    // formation qui finit avant de commencer.
    if (input.endDate < input.startDate) {
      return { ok: false, messageKey: "formation.periodReversed" };
    }

    // Le nom de l'encadrant est FIGÉ ici. Le site est lu sans compte, et la RLS
    // ne rend pas la table des entraîneurs à un visiteur : sans cette copie, sa
    // carte publique afficherait « tea-mf3k2a-9c1b ».
    const trainer = input.trainerId
      ? db.teachers.find((t) => t.id === input.trainerId)
      : undefined;
    const trainerName =
      input.trainerName?.trim() ||
      (trainer ? `${trainer.firstName} ${trainer.lastName}`.trim() : "");

    const fields = {
      kind: input.kind,
      name: label,
      description: (input.description ?? "").trim(),
      startDate: input.startDate,
      startTime: input.startTime || "",
      endDate: input.endDate,
      endTime: input.endTime || "",
      days: [...new Set(input.days ?? [])].sort(),
      trainerId: input.trainerId || undefined,
      trainerName: trainerName || undefined,
      trainerNote: input.trainerNote?.trim() || undefined,
      price: positiveMoney(input.price ?? 0),
      seances: Math.max(0, Math.round(input.seances ?? 0)),
      images: (input.images ?? []).filter(Boolean),
      hidden: input.hidden ?? false,
    };

    const existing = input.id ? db.formations.find((f) => f.id === input.id) : undefined;
    if (existing) {
      set((state) => ({
        formations: state.formations.map((f) =>
          f.id === existing.id ? { ...f, ...fields } : f,
        ),
      }));
      return { ok: true, id: existing.id };
    }

    const row: Formation = {
      ...authorStamp(),
      id: uid("frm"),
      ...fields,
      createdAt: new Date().toISOString(),
    };
    set((state) => ({ formations: [...state.formations, row] }));
    return { ok: true, id: row.id };
  },

  deleteFormation: async (id) => {
    set((state) => ({
      formations: state.formations.filter((f) => f.id !== id),
      // Les inscriptions partent avec l'annonce — c'est ce que fait le
      // `on delete cascade` en base, et le magasin doit dire la même chose.
      // Les FRAIS, eux, restent : ils ont été facturés, et parfois payés.
      formationEnrollments: state.formationEnrollments.filter((e) => e.formationId !== id),
    }));
    return { ok: true };
  },

  enrollInFormation: async ({ formationId, studentId, price, amountPaid, date, source }) => {
    const db = get();
    const formation = db.formations.find((f) => f.id === formationId);
    if (!formation) return { ok: false, messageKey: "formation.notFound" };
    const student = db.students.find((s) => s.id === studentId);
    if (!student) return { ok: false, messageKey: "student.notFound" };

    // Inscrire deux fois le même chevalier lui porterait le prix deux fois.
    const already = db.formationEnrollments.find(
      (e) => e.formationId === formationId && e.studentId === studentId,
    );
    if (already) return { ok: false, id: already.id, messageKey: "formation.alreadyEnrolled" };

    const day = date || dateKey(new Date());
    const due = positiveMoney(price ?? formation.price ?? 0);
    const enrollmentId = uid("fen");

    // LE PRIX DEVIENT UN FRAIS ORDINAIRE. C'est ce qui le fait apparaître, sans
    // une ligne de code de plus, sur la fiche du chevalier, sur la feuille de
    // présence de son groupe et dans les rapports — et ce qui permet de le
    // régler en plusieurs fois, comme n'importe quelle autre dette.
    const chargeId = due > 0 ? uid("chg") : undefined;
    if (chargeId) {
      const charge: StudentCharge = {
        ...authorStamp(),
        id: chargeId,
        studentId,
        name: formation.kind === "event" ? "Évènement" : "Formation",
        amount: due,
        description: formation.name,
        date: day,
        origin: "formation",
        paidAmount: 0,
        paid: false,
        createdAt: new Date().toISOString(),
      };
      set((state) => ({ studentCharges: [...state.studentCharges, charge] }));
    }

    const row: FormationEnrollment = {
      ...authorStamp(),
      id: enrollmentId,
      formationId,
      studentId,
      price: due,
      chargeId,
      date: day,
      source: source ?? "login",
      createdAt: new Date().toISOString(),
    };
    set((state) => ({ formationEnrollments: [...state.formationEnrollments, row] }));

    // L'ARGENT, S'IL EST LÀ. Le versement passe par le même chemin que tous les
    // autres règlements de frais : un paiement, une entrée en caisse, un reçu
    // imprimable. Rien ici ne fabrique de monnaie à part.
    const take = Math.min(positiveMoney(amountPaid ?? 0), due);
    let paid = 0;
    if (chargeId && take > 0) {
      const result = await get().payStudentCharges({
        studentId,
        lines: [{ chargeId, amount: take }],
        date: day,
        description: formation.name,
      });
      paid = result.paid ?? 0;
    }

    return { ok: true, id: enrollmentId, chargeId, due, paid };
  },

  unenrollFormation: async (id) => {
    const db = get();
    const row = db.formationEnrollments.find((e) => e.id === id);
    if (!row) return { ok: false };

    // Un frais SUR LEQUEL RIEN N'A ÉTÉ VERSÉ s'en va avec l'inscription : il ne
    // reste plus rien à réclamer. Dès qu'un dinar est tombé, il RESTE — sinon
    // l'encaissement et son reçu désigneraient une dette qui n'existe plus.
    const charge = row.chargeId ? db.studentCharges.find((c) => c.id === row.chargeId) : undefined;
    const untouched = !!charge && positiveMoney(charge.paidAmount ?? 0) === 0;

    set((state) => ({
      formationEnrollments: state.formationEnrollments.filter((e) => e.id !== id),
      studentCharges: untouched
        ? state.studentCharges.filter((c) => c.id !== row.chargeId)
        : state.studentCharges,
    }));
    return { ok: true };
  },

  // ---- Plain collection mutations -------------------------------------------
  /**
   * Ajoute une ligne à une collection, SIGNÉE du compte qui la crée.
   *
   * La signature est posée ici, au seul point de passage commun à tous les
   * écrans : un bouton n'a rien à savoir de la traçabilité, et aucune création
   * ne peut l'oublier. Un objet qui porte déjà un auteur garde le sien.
   */
  push: (key, item) => {
    const row = signed(item as object) as typeof item;
    set((state) => ({ [key]: [...(state[key] as unknown[]), row] }) as Partial<DataStore>);
  },

  updateItem: (key, id, updatedFields) => {
    set((state) => ({
      [key]: (state[key] as Array<{ id: string }>).map((x) =>
        x.id === id ? { ...x, ...updatedFields } : x,
      ),
    }) as Partial<DataStore>);
  },

  deleteFrom: (key, id) => {
    set((state) => {
      const patch: Record<string, unknown> = {
        [key]: (state[key] as Array<{ id: string }>).filter((x) => x.id !== id),
      };
      // Keep the obvious back-references clean, the way the SQL cascades did.
      if (key === "parents") {
        patch.students = state.students.map((s) =>
          s.parentId === id ? { ...s, parentId: undefined } : s,
        );
      }
      // Un chevalier effacé emporte ses frais : c'est ce que fait la contrainte
      // `on delete cascade` en base, et le magasin doit dire la même chose.
      if (key === "students") {
        patch.studentCharges = state.studentCharges.filter((c) => c.studentId !== id);
      }
      if (key === "subscriptions") {
        patch.students = state.students.map((s) =>
          s.subscriptionIds.includes(id)
            ? { ...s, subscriptionIds: s.subscriptionIds.filter((x) => x !== id) }
            : s,
        );
      }
      // Un travailleur effacé emporte ses pointages, ses acomptes, ses absences
      // et ses règlements : c'est ce que font les `on delete cascade` en base.
      // Sans cela le magasin garderait des lignes que la base vient de
      // supprimer, et la synchronisation les réécrirait au mouvement suivant —
      // sur un travailleur qui n'existe plus.
      if (key === "reception") {
        patch.workerShifts = state.workerShifts.filter((x) => x.workerId !== id);
        patch.workerAcomptes = state.workerAcomptes.filter((x) => x.workerId !== id);
        patch.workerAbsences = state.workerAbsences.filter((x) => x.workerId !== id);
        patch.workerPayments = state.workerPayments.filter((x) => x.workerId !== id);
      }
      // Un métier supprimé laisse ses fiches SANS métier — leur paie et leur
      // historique ne bougent pas, mais elles ne doivent pas continuer de
      // pointer un métier qui n'existe plus.
      if (key === "workerRoles") {
        patch.reception = state.reception.map((w) =>
          w.role === id ? { ...w, role: undefined } : w,
        );
      }
      return patch as Partial<DataStore>;
    });
  },

  deleteCashTransaction: async (id) => {
    const db = get();
    const row = db.cash.find((c) => c.id === id);
    if (!row) return { ok: false };

    /**
     * UN VERSEMENT DE CHEVALIER S'EFFACE DES DEUX CÔTÉS.
     *
     * La ligne de caisse et la ligne d'historique du chevalier ont été écrites
     * dans la même seconde, avec le même montant : c'est ce qui les apparie, le
     * même repère que `deleteStudentPayment` utilise dans l'autre sens. Quand on
     * la retrouve, on passe par ce chemin éprouvé — il reprend le solde de
     * l'emploi du temps ET retire la ligne de caisse appariée — pour que la
     * suppression depuis la caisse vaille exactement celle faite depuis la fiche.
     *
     * Un règlement de dette (`debt_payment`) a soldé des restes répartis sur
     * plusieurs achats sans garder lesquels : il reste verrouillé, ici comme sur
     * la fiche, et seule sa ligne de caisse part. Les mouvements qui n'ont pas de
     * versement de chevalier apparié (dépôts, retraits, dépenses, avances du
     * club…) s'effacent simplement.
     */
    if (row.type === "student_payment") {
      // Le versement porté par l'identifiant de la ligne, sinon (lignes d'avant
      // ce lien) le repère historique « même horodatage, même montant ».
      const linkedId = paymentIdOfCashRow(row.id);
      const pay = linkedId
        ? db.payments.find((p) => p.id === linkedId)
        : db.payments.find(
            (p) =>
              p.type === "subscription_payment" &&
              p.date === row.date &&
              money(p.amountPaid) === money(row.amount),
          );
      if (pay && pay.type === "subscription_payment") {
        return get().deleteStudentPayment(pay.id);
      }

      /**
       * UN RÈGLEMENT DE FRAIS (engagement, tenue, livre…) S'EFFACE DES DEUX
       * CÔTÉS AUSSI. N'effacer que la ligne de caisse laissait le frais « payé »
       * sur la fiche — l'engagement disparaissait des alertes sans que l'argent
       * soit nulle part. Le versement part, et le frais retrouve ce qu'il doit.
       */
      if (pay && pay.chargeId) {
        const charge = db.studentCharges.find((c) => c.id === pay.chargeId);
        const taken = money(pay.amountPaid || 0);
        set((state) => ({
          payments: state.payments.filter((p) => p.id !== pay.id),
          cash: state.cash.filter((c) => c.id !== row.id),
          studentCharges: charge
            ? state.studentCharges.map((c) => {
                if (c.id !== charge.id) return c;
                const paidAmount = positiveMoney((c.paidAmount ?? 0) - taken);
                return {
                  ...c,
                  paidAmount,
                  paid: paidAmount >= c.amount,
                  paymentId: c.paymentId === pay.id ? undefined : c.paymentId,
                };
              })
            : state.studentCharges,
        }));
        return { ok: true };
      }
    }

    /**
     * UNE DÉPENSE DU CLUB S'EFFACE DES DEUX CÔTÉS, ELLE AUSSI.
     *
     * La sortie de caisse et la ligne du registre des dépenses sont la même
     * dépense. N'effacer que la première laissait le registre — et les
     * rapports qui le lisent — réclamer une dépense dont la caisse ne savait
     * plus rien : deux totaux qui ne pouvaient plus tomber d'accord.
     */
    if (row.type === "expense") {
      const exp = expenseForCashRow(row, db.expenses);
      if (exp) {
        return get().deleteExpense(exp.id);
      }
    }

    get().deleteFrom("cash", id);
    return { ok: true };
  },

  // ===========================================================================
  //  LES DÉPENSES DU CLUB — la dépense et sa sortie de caisse, ensemble
  // ===========================================================================

  saveExpense: async (input) => {
    const name = input.name.trim();
    if (!name) return { ok: false };

    const db = get();
    const id = input.id ?? uid("exp");
    const existing = input.id ? db.expenses.find((e) => e.id === input.id) : undefined;
    if (input.id && !existing) return { ok: false };

    const amount = positiveMoney(input.amount);
    const date = (input.date || todayIso()).slice(0, 10);
    // La colonne est une clé étrangère : « aucune catégorie » s'écrit ABSENT,
    // jamais "" — et jamais une catégorie qui n'existe plus.
    const categoryId =
      input.categoryId && db.categories.some((c) => c.id === input.categoryId)
        ? input.categoryId
        : undefined;

    const row: Expense = {
      ...authorStamp(),
      ...(existing ?? {}),
      id,
      name,
      amount,
      date,
      ...(categoryId ? { categoryId } : {}),
    };
    // `...existing` aurait conservé l'ancienne catégorie quand on la retire :
    // la retirer doit la retirer.
    if (!categoryId) delete row.categoryId;

    /**
     * LA SORTIE DE CAISSE, RÉÉCRITE PLUTÔT QUE REJOUÉE.
     *
     * Elle garde son identifiant dérivé, donc corriger une dépense AJUSTE le
     * mouvement existant au lieu d'en ajouter un second — c'est ce qui faisait
     * doubler la dépense dans la caisse. Elle garde aussi sa caisse d'origine
     * et sa rubrique : la corriger ne doit pas la rapatrier sur la générale.
     */
    const cashId = expenseCashId(id);
    const previous = db.cash.find((c) => c.id === cashId);
    const categoryName = categoryId
      ? db.categories.find((c) => c.id === categoryId)?.name
      : undefined;
    const cashRow: CashTransaction | null =
      amount > 0
        ? {
            ...authorStamp(),
            ...(previous ?? {}),
            id: cashId,
            type: "expense",
            amount: -amount,
            // La date de la DÉPENSE, pas celle de la saisie : une facture de
            // mars réglée en mars doit peser sur mars, dans la caisse comme
            // dans le registre.
            date: isoOn(date, previous?.date),
            description: expenseCashDescription(name, categoryName),
            caisse: previous?.caisse ?? "general",
          }
        : null;

    set((state) => ({
      expenses: existing
        ? state.expenses.map((e) => (e.id === id ? row : e))
        : [...state.expenses, row],
      cash: cashRow
        ? previous
          ? state.cash.map((c) => (c.id === cashId ? cashRow : c))
          : [...state.cash, cashRow]
        : // Un montant ramené à zéro reprend la sortie : la caisse ne doit pas
          // garder une dépense qui n'en est plus une.
          state.cash.filter((c) => c.id !== cashId),
    }));

    return { ok: true, id };
  },

  deleteExpense: async (id) => {
    const db = get();
    const row = db.expenses.find((e) => e.id === id);
    if (!row) return { ok: false };
    // La ligne de caisse appariée part avec elle — par son identifiant dérivé,
    // et à défaut par le rapprochement de l'ancienne écriture.
    const paired = cashRowForExpense(row, db.cash);
    set((state) => ({
      expenses: state.expenses.filter((e) => e.id !== id),
      cash: paired ? state.cash.filter((c) => c.id !== paired.id) : state.cash,
    }));
    return { ok: true };
  },

  renameExpenseCategory: async (id, name) => {
    const label = name.trim();
    if (!label) return { ok: false, reason: "empty" };
    const db = get();
    if (!db.categories.some((c) => c.id === id)) return { ok: false, reason: "missing" };
    const clash = db.categories.find(
      (c) => c.id !== id && c.name.trim().toLowerCase() === label.toLowerCase(),
    );
    if (clash) return { ok: false, reason: "duplicate" };

    set((state) => ({
      categories: state.categories.map((c) => (c.id === id ? { ...c, name: label } : c)),
      // Le libellé de la ligne de caisse nomme la catégorie : la renommer doit
      // la renommer LÀ AUSSI, sinon la caisse garde l'ancien mot pour toujours.
      cash: state.cash.map((tx) => {
        if (tx.type !== "expense") return tx;
        const exp = state.expenses.find((e) => expenseCashId(e.id) === tx.id);
        if (!exp || exp.categoryId !== id) return tx;
        return { ...tx, description: expenseCashDescription(exp.name, label) };
      }),
    }));
    return { ok: true };
  },

  deleteExpenseCategory: async (id, reclassify) => {
    const db = get();
    if (!db.categories.some((c) => c.id === id)) return { ok: false, reason: "missing" };
    const held = db.expenses.filter((e) => e.categoryId === id);

    if (held.length > 0 && !reclassify) return { ok: false, reason: "in_use" };

    const target =
      reclassify && reclassify !== "unclassify" && db.categories.some((c) => c.id === reclassify)
        ? reclassify
        : undefined;
    const targetName = target ? db.categories.find((c) => c.id === target)?.name : undefined;
    const moving = new Set(held.map((e) => e.id));

    set((state) => ({
      categories: state.categories.filter((c) => c.id !== id),
      /**
       * AUCUNE DÉPENSE NE DOIT RESTER À POINTER LA CATÉGORIE DISPARUE.
       *
       * En base, `on delete set null` s'en chargeait — mais le magasin, lui,
       * gardait la clé morte, et la réplication suivante la réécrivait sur une
       * catégorie qui n'existe plus : toute la ligne était refusée.
       */
      expenses: state.expenses.map((e) => {
        if (!moving.has(e.id)) return e;
        const next = { ...e };
        if (target) next.categoryId = target;
        else delete next.categoryId;
        return next;
      }),
      cash: state.cash.map((tx) => {
        if (tx.type !== "expense") return tx;
        const exp = state.expenses.find((e) => expenseCashId(e.id) === tx.id);
        if (!exp || !moving.has(exp.id)) return tx;
        return { ...tx, description: expenseCashDescription(exp.name, targetName) };
      }),
    }));

    return { ok: true, moved: held.length };
  },

  cashMove: (type, amount, description, date, categoryId, caisse) => {
    let isoDate = new Date().toISOString();
    if (date) {
      isoDate =
        date.length === 10
          ? `${date}T${new Date().toISOString().substring(11)}`
          : new Date(date).toISOString();
    }
    const signedAmount = type === "withdraw" ? -Math.abs(amount) : Math.abs(amount);
    const item: CashTransaction = {
      ...authorStamp(),
      id: uid("csh"),
      type,
      amount: signedAmount,
      date: isoDate,
      description,
      // Une rubrique vide reste ABSENTE : la colonne est une clé étrangère.
      ...(categoryId ? { categoryId } : {}),
      // Sans précision, c'est la caisse générale — le comportement de toujours.
      caisse: caisse ?? "general",
    };
    set((state) => ({ cash: [...state.cash, item] }));
  },

  // ===========================================================================
  //  L'ÉCURIE — les chevaux, leur achat, leur vente, ce qu'ils coûtent
  // ===========================================================================

  saveHorse: async (input) => {
    const name = input.name.trim();
    if (!name) return { ok: false };
    const db = get();
    const existing = input.id ? db.horses.find((h) => h.id === input.id) : undefined;
    const id = existing?.id ?? uid("hrs");

    const horse: Horse = {
      ...(existing ?? {}),
      ...authorStamp(),
      ...input,
      id,
      name,
      status: input.status ?? existing?.status ?? "available",
      origin: input.origin ?? existing?.origin ?? "stable",
      ownerKind: input.ownerKind ?? existing?.ownerKind ?? "club",
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    } as Horse;

    /**
     * L'ARGENT DE L'ACHAT NE SORT QU'UNE FOIS.
     *
     * Un cheval acheté à 400 000 DA sort 400 000 DA de la caisse le jour de sa
     * saisie. Corriger ensuite le prix ne doit pas les sortir une seconde fois :
     * on cherche le mouvement déjà écrit et on l'AJUSTE. C'est aussi ce qui
     * permet de ramener un prix à zéro (un cheval né sur place, finalement) sans
     * laisser une dépense fantôme derrière soi.
     */
    const price = positiveMoney(horse.purchasePrice ?? 0);
    const cashId = `csh-horse-${id}`;
    const buys = horse.origin === "purchase" && price > 0;
    const previous = db.cash.find((c) => c.id === cashId);
    const purchaseRow: CashTransaction | null = buys
      ? {
          ...authorStamp(),
          ...(previous ?? {}),
          id: cashId,
          type: "horse_purchase",
          amount: -price,
          date: isoOn(horse.purchaseDate),
          description: `Achat du cheval « ${name} »${horse.sellerName ? ` — ${horse.sellerName}` : ""}`,
          caisse: "general",
        }
      : null;

    set((state) => ({
      horses: existing
        ? state.horses.map((h) => (h.id === id ? horse : h))
        : [...state.horses, horse],
      cash: purchaseRow
        ? previous
          ? state.cash.map((c) => (c.id === cashId ? purchaseRow : c))
          : [...state.cash, purchaseRow]
        : state.cash.filter((c) => c.id !== cashId),
    }));
    return { ok: true, id };
  },

  deleteHorse: async (id) => {
    set((state) => {
      const sales = state.horseSales.filter((s) => s.horseId === id);
      const saleIds = new Set(sales.map((s) => s.id));
      const payments = state.horseSalePayments.filter((p) => saleIds.has(p.saleId));
      const expenses = state.horseExpenses.filter((e) => e.horseId === id);
      const ownerPayments = state.horseOwnerPayments.filter((p) => p.horseId === id);
      // Tous les mouvements que ce cheval a écrits partent avec lui : l'achat,
      // la vente, ses versements, ses dépenses de club et ses règlements.
      const cashIds = new Set(
        [
          `csh-horse-${id}`,
          ...sales.map((s) => s.cashId),
          ...payments.map((p) => p.cashId),
          ...expenses.map((e) => e.cashId),
          ...ownerPayments.map((p) => p.cashId),
        ].filter(Boolean) as string[],
      );
      return {
        horses: state.horses.filter((h) => h.id !== id),
        horseSales: state.horseSales.filter((s) => s.horseId !== id),
        horseSalePayments: state.horseSalePayments.filter((p) => !saleIds.has(p.saleId)),
        horseExpenses: state.horseExpenses.filter((e) => e.horseId !== id),
        horseOwnerPayments: state.horseOwnerPayments.filter((p) => p.horseId !== id),
        cash: state.cash.filter((c) => !cashIds.has(c.id)),
      };
    });
    return { ok: true };
  },

  saveHorseSale: async (input) => {
    const db = get();
    const horse = db.horses.find((h) => h.id === input.horseId);
    if (!horse) return { ok: false };
    const existing = input.id ? db.horseSales.find((s) => s.id === input.id) : undefined;
    const id = existing?.id ?? uid("hsl");

    const total = positiveMoney(input.total);
    const paid = Math.min(positiveMoney(input.paid), total);
    const rest = money(total - paid);
    const cashId = existing?.cashId ?? `csh-hsale-${id}`;

    const sale: HorseSale = {
      ...(existing ?? {}),
      ...authorStamp(),
      ...input,
      id,
      horseName: horse.name,
      total,
      paid,
      rest,
      status: rest > 0 ? "debt" : "completed",
      cashId: paid > 0 ? cashId : undefined,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    } as HorseSale;

    const previous = db.cash.find((c) => c.id === cashId);
    const cashRow: CashTransaction | null =
      paid > 0
        ? {
            ...authorStamp(),
            ...(previous ?? {}),
            id: cashId,
            type: "horse_sale",
            amount: paid,
            date: isoOn(input.date),
            description: `Vente du cheval « ${horse.name} » — ${sale.buyerName}`,
            caisse: "general",
          }
        : null;

    set((state) => ({
      horseSales: existing
        ? state.horseSales.map((s) => (s.id === id ? sale : s))
        : [...state.horseSales, sale],
      // Le cheval quitte l'écurie : il est vendu.
      horses: state.horses.map((h) =>
        h.id === input.horseId ? { ...h, status: "sold" as const } : h,
      ),
      cash: cashRow
        ? previous
          ? state.cash.map((c) => (c.id === cashId ? cashRow : c))
          : [...state.cash, cashRow]
        : state.cash.filter((c) => c.id !== cashId),
    }));
    return { ok: true, id };
  },

  deleteHorseSale: async (id) => {
    set((state) => {
      const sale = state.horseSales.find((s) => s.id === id);
      if (!sale) return {};
      const payments = state.horseSalePayments.filter((p) => p.saleId === id);
      const cashIds = new Set(
        [sale.cashId, ...payments.map((p) => p.cashId)].filter(Boolean) as string[],
      );
      return {
        horseSales: state.horseSales.filter((s) => s.id !== id),
        horseSalePayments: state.horseSalePayments.filter((p) => p.saleId !== id),
        // La vente annulée rend le cheval à l'écurie.
        horses: state.horses.map((h) =>
          h.id === sale.horseId ? { ...h, status: "available" as const } : h,
        ),
        cash: state.cash.filter((c) => !cashIds.has(c.id)),
      };
    });
    return { ok: true };
  },

  payHorseSale: async ({ saleId, amount, date, description }) => {
    const db = get();
    const sale = db.horseSales.find((s) => s.id === saleId);
    if (!sale) return { ok: false };
    const value = Math.min(positiveMoney(amount), sale.rest);
    if (value <= 0) return { ok: false };

    const id = uid("hsp");
    const cashId = `csh-hsp-${id}`;
    const row: HorseSalePayment = {
      ...authorStamp(),
      id,
      saleId,
      amount: value,
      date: date ?? dateKey(new Date()),
      description,
      cashId,
      createdAt: new Date().toISOString(),
    };
    const cashRow: CashTransaction = {
      ...authorStamp(),
      id: cashId,
      type: "horse_sale",
      amount: value,
      date: isoOn(row.date),
      description: `Versement sur la vente du cheval « ${sale.horseName} » — ${sale.buyerName}`,
      caisse: "general",
    };

    set((state) => ({
      horseSalePayments: [...state.horseSalePayments, row],
      horseSales: state.horseSales.map((s) =>
        s.id === saleId
          ? {
              ...s,
              paid: money(s.paid + value),
              rest: money(s.rest - value),
              status: money(s.rest - value) > 0 ? ("debt" as const) : ("completed" as const),
            }
          : s,
      ),
      cash: [...state.cash, cashRow],
    }));
    return { ok: true, id };
  },

  updateHorseSalePayment: async (id, fields) => {
    const db = get();
    const row = db.horseSalePayments.find((p) => p.id === id);
    if (!row) return { ok: false };
    const sale = db.horseSales.find((s) => s.id === row.saleId);
    if (!sale) return { ok: false };
    // Le nouveau montant ne peut pas dépasser ce qui reste dû UNE FOIS l'ancien
    // repris : sans cela, corriger un versement pourrait faire payer deux fois.
    const ceiling = money(sale.rest + row.amount);
    const next = fields.amount === undefined ? row.amount : Math.min(positiveMoney(fields.amount), ceiling);
    const delta = money(next - row.amount);

    set((state) => ({
      horseSalePayments: state.horseSalePayments.map((p) =>
        p.id === id ? { ...p, ...fields, amount: next } : p,
      ),
      horseSales: state.horseSales.map((s) =>
        s.id === row.saleId
          ? {
              ...s,
              paid: money(s.paid + delta),
              rest: money(s.rest - delta),
              status: money(s.rest - delta) > 0 ? ("debt" as const) : ("completed" as const),
            }
          : s,
      ),
      cash: state.cash.map((c) =>
        c.id === row.cashId
          ? { ...c, amount: next, date: fields.date ? isoOn(fields.date) : c.date }
          : c,
      ),
    }));
    return { ok: true };
  },

  deleteHorseSalePayment: async (id) => {
    set((state) => {
      const row = state.horseSalePayments.find((p) => p.id === id);
      if (!row) return {};
      return {
        horseSalePayments: state.horseSalePayments.filter((p) => p.id !== id),
        horseSales: state.horseSales.map((s) =>
          s.id === row.saleId
            ? {
                ...s,
                paid: money(s.paid - row.amount),
                rest: money(s.rest + row.amount),
                status: "debt" as const,
              }
            : s,
        ),
        cash: state.cash.filter((c) => c.id !== row.cashId),
      };
    });
    return { ok: true };
  },

  saveHorseExpense: async (input) => {
    const db = get();
    const horse = db.horses.find((h) => h.id === input.horseId);
    if (!horse) return { ok: false };
    const amount = positiveMoney(input.amount);
    if (amount <= 0) return { ok: false };

    const existing = input.id ? db.horseExpenses.find((e) => e.id === input.id) : undefined;
    const id = existing?.id ?? uid("hex");
    // Le cheval du club paie sur la caisse ; celui d'un pensionnaire porte la
    // dépense au compte de son propriétaire, et la caisse ne bouge pas.
    const ownerDebt = horse.ownerKind !== "club";
    const cashId = `csh-hex-${id}`;

    const row: HorseExpense = {
      ...(existing ?? {}),
      ...authorStamp(),
      ...input,
      id,
      amount,
      ownerDebt,
      cashId: ownerDebt ? undefined : cashId,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    } as HorseExpense;

    const previous = db.cash.find((c) => c.id === cashId);
    const cashRow: CashTransaction | null = ownerDebt
      ? null
      : {
          ...authorStamp(),
          ...(previous ?? {}),
          id: cashId,
          type: "horse_expense",
          amount: -amount,
          date: isoOn(input.date),
          description: `Écurie — ${input.categoryName || "dépense"} · cheval « ${horse.name} »`,
          caisse: "general",
        };

    set((state) => ({
      horseExpenses: existing
        ? state.horseExpenses.map((e) => (e.id === id ? row : e))
        : [...state.horseExpenses, row],
      cash: cashRow
        ? previous
          ? state.cash.map((c) => (c.id === cashId ? cashRow : c))
          : [...state.cash, cashRow]
        : state.cash.filter((c) => c.id !== cashId),
    }));
    return { ok: true, id };
  },

  deleteHorseExpense: async (id) => {
    set((state) => {
      const row = state.horseExpenses.find((e) => e.id === id);
      if (!row) return {};
      return {
        horseExpenses: state.horseExpenses.filter((e) => e.id !== id),
        cash: row.cashId ? state.cash.filter((c) => c.id !== row.cashId) : state.cash,
      };
    });
    return { ok: true };
  },

  payHorseOwner: async ({ horseId, amount, date, description }) => {
    const db = get();
    const horse = db.horses.find((h) => h.id === horseId);
    if (!horse) return { ok: false };
    const value = positiveMoney(amount);
    if (value <= 0) return { ok: false };

    const id = uid("hop");
    const cashId = `csh-hop-${id}`;
    const row: HorseOwnerPayment = {
      ...authorStamp(),
      id,
      horseId,
      amount: value,
      date: date ?? dateKey(new Date()),
      description,
      cashId,
      createdAt: new Date().toISOString(),
    };
    const cashRow: CashTransaction = {
      ...authorStamp(),
      id: cashId,
      type: "horse_owner_payment",
      amount: value,
      date: isoOn(row.date),
      description: `Écurie — règlement du propriétaire du cheval « ${horse.name} »`,
      caisse: "general",
    };

    set((state) => ({
      horseOwnerPayments: [...state.horseOwnerPayments, row],
      cash: [...state.cash, cashRow],
    }));
    return { ok: true, id };
  },

  updateHorseOwnerPayment: async (id, fields) => {
    set((state) => {
      const row = state.horseOwnerPayments.find((p) => p.id === id);
      if (!row) return {};
      const amount = fields.amount === undefined ? row.amount : positiveMoney(fields.amount);
      return {
        horseOwnerPayments: state.horseOwnerPayments.map((p) =>
          p.id === id ? { ...p, ...fields, amount } : p,
        ),
        cash: state.cash.map((c) =>
          c.id === row.cashId
            ? { ...c, amount, date: fields.date ? isoOn(fields.date) : c.date }
            : c,
        ),
      };
    });
    return { ok: true };
  },

  deleteHorseOwnerPayment: async (id) => {
    set((state) => {
      const row = state.horseOwnerPayments.find((p) => p.id === id);
      if (!row) return {};
      return {
        horseOwnerPayments: state.horseOwnerPayments.filter((p) => p.id !== id),
        cash: state.cash.filter((c) => c.id !== row.cashId),
      };
    });
    return { ok: true };
  },

  // ===========================================================================
  //  LES AUTRES DETTES
  // ===========================================================================

  saveOtherDebt: async (input) => {
    const name = input.personName.trim();
    const amount = positiveMoney(input.amount);
    if (!name || amount <= 0) return { ok: false };
    const db = get();
    const existing = input.id ? db.otherDebts.find((d) => d.id === input.id) : undefined;
    const id = existing?.id ?? uid("odb");

    const row: OtherDebt = {
      ...(existing ?? {}),
      ...authorStamp(),
      ...input,
      id,
      personName: name,
      amount,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    } as OtherDebt;

    set((state) => ({
      otherDebts: existing
        ? state.otherDebts.map((d) => (d.id === id ? row : d))
        : [...state.otherDebts, row],
    }));
    return { ok: true, id };
  },

  deleteOtherDebt: async (id) => {
    set((state) => {
      const payments = state.otherDebtPayments.filter((p) => p.debtId === id);
      const cashIds = new Set(payments.map((p) => p.cashId).filter(Boolean) as string[]);
      return {
        otherDebts: state.otherDebts.filter((d) => d.id !== id),
        otherDebtPayments: state.otherDebtPayments.filter((p) => p.debtId !== id),
        cash: state.cash.filter((c) => !cashIds.has(c.id)),
      };
    });
    return { ok: true };
  },

  payOtherDebt: async ({ debtId, amount, date, description }) => {
    const db = get();
    const debt = db.otherDebts.find((d) => d.id === debtId);
    if (!debt) return { ok: false };
    const already = db.otherDebtPayments
      .filter((p) => p.debtId === debtId)
      .reduce((s, p) => s + p.amount, 0);
    const value = Math.min(positiveMoney(amount), money(debt.amount - already));
    if (value <= 0) return { ok: false };

    const id = uid("odp");
    const cashId = `csh-odp-${id}`;
    const row: OtherDebtPayment = {
      ...authorStamp(),
      id,
      debtId,
      amount: value,
      date: date ?? dateKey(new Date()),
      description,
      cashId,
      createdAt: new Date().toISOString(),
    };
    const cashRow: CashTransaction = {
      ...authorStamp(),
      id: cashId,
      type: "other_debt_payment",
      amount: value,
      date: isoOn(row.date),
      description: `Autre dette — règlement de ${debt.personName}`,
      caisse: "general",
    };

    set((state) => ({
      otherDebtPayments: [...state.otherDebtPayments, row],
      cash: [...state.cash, cashRow],
    }));
    return { ok: true, id };
  },

  updateOtherDebtPayment: async (id, fields) => {
    set((state) => {
      const row = state.otherDebtPayments.find((p) => p.id === id);
      if (!row) return {};
      const amount = fields.amount === undefined ? row.amount : positiveMoney(fields.amount);
      return {
        otherDebtPayments: state.otherDebtPayments.map((p) =>
          p.id === id ? { ...p, ...fields, amount } : p,
        ),
        cash: state.cash.map((c) =>
          c.id === row.cashId
            ? { ...c, amount, date: fields.date ? isoOn(fields.date) : c.date }
            : c,
        ),
      };
    });
    return { ok: true };
  },

  deleteOtherDebtPayment: async (id) => {
    set((state) => {
      const row = state.otherDebtPayments.find((p) => p.id === id);
      if (!row) return {};
      return {
        otherDebtPayments: state.otherDebtPayments.filter((p) => p.id !== id),
        cash: state.cash.filter((c) => c.id !== row.cashId),
      };
    });
    return { ok: true };
  },

  updateSchool: (updatedFields) => {
    set((state) => ({ school: { ...state.school, ...updatedFields } }));
  },

  restoreState: (dump) => set(() => ({ ...dump })),

  /** Empties the local snapshot. The database is untouched — the next
   *  `fetchAll()` simply reads it again. */
  reset: () => {
    lastAbsenceRun = null;
    set({ ...emptyDatabase(), loaded: false });
  },
}));
