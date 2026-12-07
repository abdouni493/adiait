"use client";

/**
 * "Nouveau chevalier" — the ONE student screen of the app, for creating AND for
 * editing. Passing a `student` turns it into "Modifier le chevalier": exactly the
 * same fields, pre-filled, with the identity, the cas, les emplois du temps et
 * les soldes tous modifiables, plus l'identifiant et le mot de passe du
 * portail que seule une fiche existante possède.
 *
 * Used from the Chevaliers page, from the dashboard, and from a group's présence
 * sheet (where the emploi du temps of the group arrives pre-ticked).
 *
 * Reception types the identity, picks the billing case, ticks the emplois du
 * temps the student follows and — for EACH of them — L'AVANCE que la famille
 * verse aujourd'hui : cet argent devient le SOLDE d'ouverture de cet emploi.
 *
 * L'enregistrement propose alors DEUX documents, dans cet ordre :
 *  1. le REÇU DE L'AVANCE, dès qu'un dinar a été versé — c'est une entrée
 *     d'argent, elle mérite sa propre pièce, avec la carte crédité et le solde
 *     qui en résulte emploi par emploi. Le versement part en même temps dans la
 *     caisse et dans l'historique des paiements du chevalier ;
 *  2. le BON D'INSCRIPTION, qui récapitule l'identité, les emplois du temps et
 *     ce qui a été versé sur chacun.
 *
 * La GRATUITÉ se coche emploi du temps par emploi du temps : un « cas spécial »
 * arrive avec tous ses emplois cochés « offert », et décocher l'un d'eux le
 * rend payant — le club et l'entraîneur sont alors réglés pour ce module-là
 * comme pour n'importe quel chevalier.
 *
 * A child never starts an emploi at its séance 1: he comes in WHERE THE GROUP
 * STANDS. Registered while the group lives its 2nd month on its 3rd séance, he
 * is written on M2 · séance 3 — his solde is credited to M2, the two séances
 * that opened that month stay blank on his row, and M1 never lists him.
 */

import { useMemo, useState } from "react";
import { useData, uid } from "@/lib/store/data";
import { useSettings } from "@/lib/store/settings";
import { useToast } from "@/lib/store/toast";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input, SearchInput } from "@/components/ui/SearchInput";
import { Badge } from "@/components/ui/Badge";
import {
  AlertTriangle,
  BookOpen,
  Building2,
  CalendarClock,
  Check,
  ClipboardCheck,
  Gift,
  HandCoins,
  KeyRound,
  Percent,
  ShieldCheck,
  Ticket,
  Trash2,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";
import {
  FicheHero,
  FicheSection,
  FicheStepper,
  HeroChip,
  type FicheStep,
} from "@/components/students/FicheLayout";
import { AnimatePresence, motion } from "framer-motion";
import { createRoleUser, resetUserPassword, updateUserEmail } from "@/lib/accounts/users";
import { formatDA } from "@/lib/utils";
import {
  inscriptionVoucherHtml,
  soldReceiptHtml,
  type SoldReceiptLine,
} from "@/lib/reports/documents";
import { PrintAsk } from "@/components/attendance/PresenceSheet";
import {
  ClassTimingPicker,
  toggleTimingSelection,
  useClassTimings,
  type ClassTimingOption,
  type TimingScope,
} from "@/components/students/ClassTimingPicker";
import {
  carteShort,
  cycleSizeOf,
  formatDateFr,
  joinPointFor,
  nextRegistrationNumber,
  registrationFeeFor,
  registrationFeeSubIds,
  registrationNumberOf,
  schoolMonthShareOf,
  schoolPerSeanceOf,
  soldFor,
  studentMonthPrice,
  teacherMonthShareOf,
  teacherPerSeanceOf,
  todayIso,
} from "@/lib/helpers";
import { positiveMoney } from "@/lib/utils";
import { placementBacklogCount, placementDates, type PlacementChoice } from "@/lib/placement";
import { PlacementPicker } from "@/components/students/PlacementPicker";
import type {
  CaseReduction,
  DiscountType,
  Student,
  StudentCase,
  Subscription,
  SubscriptionDates,
} from "@/lib/types";

/** The billing cases offered when creating a student. */
export const STUDENT_CASE_OPTIONS: { value: StudentCase; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "special", label: "Cas spécial (gratuit)" },
  { value: "teacher_child", label: "Fils d'entraîneur" },
  { value: "reduction", label: "Réduction" },
  { value: "school_only", label: "Club seulement" },
];

/**
 * RÉDUCTION PAR CARTE — la part club et la part entraîneur recalculées à partir
 * d'un nouveau total de carte, au prorata EXACT de leur part normale. Le même
 * partage que `caseReductionCut` applique au débit des présences et à la paie.
 */
function carteReductionSplit(sub: Subscription | undefined, newTotal: number) {
  const size = Math.max(1, cycleSizeOf(sub));
  const schoolCarte = schoolMonthShareOf(sub);
  const teacherCarte = teacherMonthShareOf(sub);
  const splittable = schoolCarte + teacherCarte;
  const total = positiveMoney(newTotal);
  const clamped = splittable > 0 ? Math.min(total, splittable) : total;
  const club = splittable > 0 ? positiveMoney(clamped * (schoolCarte / splittable)) : clamped;
  const trainer = positiveMoney(clamped - club);
  return {
    size,
    club,
    trainer,
    perSeance: positiveMoney(clamped / size),
    splittable,
    full: splittable > 0 ? splittable : positiveMoney((sub?.pricePerSession ?? 0) * size),
  };
}

/** L'icône et la phrase de chaque cas, sur ses cartes de choix. */
const CASE_META: Record<StudentCase, { icon: typeof Ticket; hint: string }> = {
  normal: { icon: UserRound, hint: "Tarif plein, club + entraîneur." },
  special: { icon: Gift, hint: "Emplois offerts, rien n'est payé." },
  teacher_child: { icon: HandCoins, hint: "Payé sur le salaire du père." },
  reduction: { icon: Percent, hint: "Remise par séance, ou prix de carte fixé à la main." },
  school_only: { icon: Building2, hint: "Seule la part du club est due." },
};

/** Une case du récapitulatif. */
function RecapTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "primary" | "success" | "danger";
}) {
  const cls = {
    primary: "border-primary/25 bg-primary-50/60 text-primary",
    success: "border-success/30 bg-success/10 text-success",
    danger: "border-danger/30 bg-danger/10 text-danger",
  }[tone];
  return (
    <div className={`rounded-xl border px-3 py-2.5 ${cls}`}>
      <span className="block text-[9px] font-bold uppercase tracking-wider text-muted">{label}</span>
      <strong className="font-display text-base">{value}</strong>
    </div>
  );
}

export interface StudentFicheProps {
  open: boolean;
  onClose: () => void;
  /** emplois du temps ticked as soon as the screen opens (the group it was
   *  opened from, typically) */
  defaultSubIds?: string[];
  /** the day he comes in on — the séance of THAT day is the one he joins on
   *  (the présence sheet passes the journée it is working; today otherwise) */
  joinDate?: string;
  /** an existing fiche: the very same screen, in edit mode */
  student?: Student | null;
  /**
   * LES CATÉGORIES À OUVRIR D'EMBLÉE dans le catalogue d'inscription.
   *
   * L'activation d'un compte créé depuis la page de connexion s'en sert : elle
   * sait déjà dans quelle catégorie l'intendance range le nouveau venu, et
   * l'écran s'ouvre dessus au lieu de la lui faire rechercher.
   */
  defaultOpenClassIds?: string[];
  /** ce que la fiche porte à sa création, quand on la préremplit (activation
   *  d'un compte : le nom, le téléphone et la date de naissance sont connus) */
  prefill?: Partial<Student>;
  onCreated?: (student: Student) => void;
}

/** Un document que la fiche propose d'imprimer une fois enregistrée. */
export interface PrintOffer {
  html: string;
  question: string;
}

export function CreateStudentModal(props: StudentFicheProps) {
  /**
   * Les documents vivent HORS du formulaire : ils sont proposés une fois
   * l'écran fermé, donc ils doivent survivre à son démontage. Ils sont proposés
   * l'un après l'autre — le reçu de l'avance d'abord, parce que c'est de
   * l'argent et que la famille l'attend au guichet, le bon d'inscription
   * ensuite — et refuser le premier n'empêche jamais d'imprimer le second.
   */
  const [offers, setOffers] = useState<PrintOffer[]>([]);
  const current = offers[0];
  return (
    <>
      {props.open && (
        <StudentFiche
          key={props.student?.id ?? `new|${(props.defaultSubIds ?? []).join("|")}`}
          {...props}
          onPrintOffers={setOffers}
        />
      )}
      {current && (
        <PrintAsk
          key={current.question}
          html={current.html}
          onClose={() => setOffers((prev) => prev.slice(1))}
          question={current.question}
        />
      )}
    </>
  );
}

function StudentFiche({
  onClose,
  defaultSubIds = [],
  joinDate,
  student: editing,
  defaultOpenClassIds,
  prefill,
  onCreated,
  onPrintOffers,
}: StudentFicheProps & { onPrintOffers: (offers: PrintOffer[]) => void }) {
  const db = useData();
  const {
    school,
    teachers,
    subscriptions,
    push,
    addSold,
    setStudentPassword,
    updateItem,
    subscribeStudent,
    unsubscribeStudent,
  } = db;
  const isEdit = !!editing;
  const { language } = useSettings();
  const { addToast } = useToast();
  const { subLabel } = useClassTimings();

  // identity — a creation starts blank, an edit starts on the fiche
  const [firstName, setFirstName] = useState(editing?.firstName ?? prefill?.firstName ?? "");
  const [lastName, setLastName] = useState(editing?.lastName ?? prefill?.lastName ?? "");
  const [birthDate, setBirthDate] = useState(editing?.birthDate ?? prefill?.birthDate ?? "");
  const [phone, setPhone] = useState(editing?.phone ?? prefill?.phone ?? "");
  /** Le SECOND numéro : celui qu'on compose quand le premier ne répond pas. */
  const [phone2, setPhone2] = useState(editing?.phone2 ?? prefill?.phone2 ?? "");
  /**
   * L'ADRESSE — facultative, et elle ne commande rien.
   *
   * Elle ne décide ni d'un tarif, ni d'un groupe, ni d'un document : elle sert
   * à retrouver une famille, et c'est déjà beaucoup. Une fiche sans adresse est
   * une fiche complète.
   */
  const [address, setAddress] = useState(editing?.address ?? prefill?.address ?? "");

  // billing case
  const [studentCase, setStudentCase] = useState<StudentCase>(
    editing?.studentCase ?? (editing?.isFree ? "special" : "normal"),
  );
  const [teacherFatherId, setTeacherFatherId] = useState(editing?.teacherFatherId ?? "");
  const [teacherSearch, setTeacherSearch] = useState("");
  const [caseRedType, setCaseRedType] = useState<DiscountType>(
    editing?.caseReduction?.type ?? "percent",
  );
  const [caseRedSchool, setCaseRedSchool] = useState(editing?.caseReduction?.schoolValue ?? 0);
  const [caseRedTeacher, setCaseRedTeacher] = useState(editing?.caseReduction?.teacherValue ?? 0);
  /**
   * LE MODE DE LA RÉDUCTION :
   *  - `seance` : une remise sur la part club et/ou entraîneur de chaque séance,
   *  - `carte` : un TOTAL DE CARTE fixé à la main, emploi par emploi (ci-dessous),
   *    dont club et entraîneur se partagent le prix au prorata.
   */
  const [caseRedMode, setCaseRedMode] = useState<"seance" | "carte">(
    editing?.caseReduction?.mode ?? "seance",
  );
  /** Réduction par carte : le total de carte fixé par emploi du temps (id -> DA). */
  const [caseRedCarteTotals, setCaseRedCarteTotals] = useState<Record<string, number>>(
    () => editing?.caseReduction?.carteTotals ?? {},
  );
  const [unpaidTeacherIds, setUnpaidTeacherIds] = useState<string[]>(
    editing?.unpaidTeacherIds ?? [],
  );

  // inscriptions + the solde paid on each of them
  const [subIds, setSubIds] = useState<string[]>(editing?.subscriptionIds ?? defaultSubIds);
  /**
   * « Cas spécial » : les emplois du temps OFFERTS.
   *
   * Une fiche existante démarre sur ce qu'elle porte ; une fiche qui n'a jamais
   * détaillé sa gratuité (ou un chevalier qu'on bascule en cas spécial maintenant)
   * démarre TOUT COCHÉ — c'est ainsi que le cas se lisait avant d'être détaillé.
   */
  const [freeSubIds, setFreeSubIds] = useState<string[]>(
    () => editing?.freeSubscriptionIds ?? editing?.subscriptionIds ?? defaultSubIds,
  );
  /**
   * « CLUB SEULEMENT » : LES EMPLOIS DU TEMPS OÙ L'OPTION EST ACTIVE.
   *
   * Exactement comme la gratuité, l'option se coche emploi par emploi. Sur un
   * emploi ACTIVÉ, la famille ne verse que la part du club, l'entraîneur
   * n'est pas payé pour ce chevalier et celui-ci n'apparaît même pas sur l'écran
   * de paie de cet entraîneur. Sur un emploi NON activé, tout se calcule
   * normalement — le club ET l'entraîneur sont réglés.
   *
   * Une fiche qui n'a jamais détaillé son cas (ou un chevalier qu'on bascule
   * maintenant en « club seule ») démarre TOUT COCHÉ : c'est ainsi que le cas
   * se lisait avant d'être détaillé.
   */
  const [schoolOnlySubIds, setSchoolOnlySubIds] = useState<string[]>(
    () => editing?.schoolOnlySubscriptionIds ?? editing?.subscriptionIds ?? defaultSubIds,
  );
  const [solds, setSolds] = useState<Record<string, number>>({});
  /**
   * L'ENGAGEMENT, REGLE AU GUICHET LE JOUR DE L'INSCRIPTION.
   *
   * L'engagement est le frais d'entree propre a UN creneau — la tenue,
   * l'equipement, l'assurance du groupe. Il naissait toujours IMPAYE : la
   * famille payait au comptoir, et personne ne pouvait le saisir avant d'avoir
   * enregistre la fiche, puis rouvert « Dettes & frais ».
   *
   * Le guichet le regle donc ICI, dans le meme geste :
   *
   *  - on COCHE l'emploi dont l'engagement est verse aujourd'hui,
   *  - le montant arrive PRE-REMPLI au total de l'engagement de ce creneau, et
   *    se corrige a la main — une famille qui ne donne que la moitie est le cas
   *    ordinaire, pas l'exception,
   *  - LE RESTE se calcule tout seul et part en dette sur sa fiche, ou il
   *    continue d'alerter jusqu'a ce qu'il soit solde.
   */
  const [engagementPaidOn, setEngagementPaidOn] = useState<string[]>([]);
  const [engagementPaid, setEngagementPaid] = useState<Record<string, number>>({});
  /**
   * L'ENGAGEMENT, RÉGLABLE DÈS LA CRÉATION :
   *  - `engagementWaived` : les emplois dont l'engagement est DÉSACTIVÉ — aucun
   *    frais d'entrée n'est porté au chevalier (un geste commercial, ou un
   *    chevalier déjà équipé),
   *  - `engagementTotal` : le montant d'engagement RÉDUIT, emploi par emploi,
   *    quand le club accorde une remise sur le frais d'entrée lui-même. Absent =
   *    le tarif ordinaire du créneau.
   */
  /** Les emplois dont l'engagement était DÉJÀ désactivé sur la fiche rouverte. */
  const initialWaived = useMemo(
    () =>
      Object.entries(editing?.subscriptionDates ?? {})
        .filter(([, d]) => d?.engagementWaived)
        .map(([subId]) => subId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [engagementWaived, setEngagementWaived] = useState<string[]>(initialWaived);
  const [engagementTotal, setEngagementTotal] = useState<Record<string, number>>({});
  /**
   * OÙ LA RÉCEPTION EN EST dans le catalogue : le niveau (« catégorie ») et
   * l'année. Ils sont enregistrés MÊME SANS emploi du temps coché, pour que la
   * modification de la fiche rouvre là où le chevalier a été inscrit au lieu d'un
   * primaire/1AP qui ne le concerne pas.
   */
  const [enrollLevel, setEnrollLevel] = useState<string>(editing?.enrollmentLevel ?? "");
  const [enrollYear, setEnrollYear] = useState<string>(editing?.enrollmentYear ?? "");
  /**
   * LES CATÉGORIES OUVERTES D'EMBLÉE dans le catalogue.
   *
   * Celles qu'on impose (l'activation d'un compte en désigne une), puis celle
   * que la fiche a retenue la dernière fois. Le catalogue y ajoute de lui-même
   * les catégories des inscriptions en cours : un chevalier retrouve donc
   * toujours ses créneaux sous les yeux.
   */
  const openedKey = (defaultOpenClassIds ?? []).join("|");
  const defaultClassIds = useMemo(
    () =>
      [...new Set([...(defaultOpenClassIds ?? []), editing?.enrollmentLevel ?? ""])].filter(
        (id) => !!id && db.classes.some((c) => c.id === id),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [openedKey, editing?.enrollmentLevel, db.classes],
  );
  /** Ce que la famille règle TOUT DE SUITE sur les frais d'inscription. */
  const [feePaidNow, setFeePaidNow] = useState<number>(0);
  const [busy, setBusy] = useState(false);

  /**
   * LE COMPTE DE CONNEXION DU CHEVALIER — un CHOIX, plus un automatisme.
   *
   * La fiche fabriquait jusqu'ici un email et un mot de passe en silence, pour
   * tout le monde : un chevalier de six ans repartait avec des identifiants que
   * personne ne lui donnerait jamais, et le club portait un compte de plus à
   * chaque inscription.
   *
   * Le guichet décide donc maintenant. SANS compte, la fiche porte un
   * identifiant fabriqué par l'application (« stu-… ») et vit très bien ainsi :
   * présences, soldes, paiements, tout fonctionne. AVEC compte, l'email et le
   * mot de passe saisis ouvrent une ligne dans `auth.users` avec le rôle
   * chevalier, et il se connecte par la porte normale — sans autre formalité.
   */
  const [wantAccount, setWantAccount] = useState(false);
  const [accEmail, setAccEmail] = useState("");
  const [accPassword, setAccPassword] = useState("");

  /**
   * LE PARENT DU CHEVALIER, RATTACHÉ OU CRÉÉ DEPUIS CETTE FICHE.
   *
   * Trois cas : aucun parent, un parent qui existe déjà, ou un parent qu'on
   * crée ici même — avec les mêmes champs que l'écran Parents, et la même
   * possibilité de lui ouvrir un compte de connexion.
   */
  const [parentMode, setParentMode] = useState<"none" | "existing" | "new">("none");
  const [parentId, setParentId] = useState(editing?.parentId ?? "");
  /** LA RECHERCHE DU PARENT — par nom, prénom ou numéro de téléphone.
   *  Une liste déroulante de cent parents ne se lit pas : on tape trois
   *  lettres du nom ou les derniers chiffres du téléphone, et on choisit. */
  const [parentQuery, setParentQuery] = useState("");
  const [pFirstName, setPFirstName] = useState("");
  const [pLastName, setPLastName] = useState("");
  const [pPhone, setPPhone] = useState("");
  const [pEmail, setPEmail] = useState("");
  const [pWantAccount, setPWantAccount] = useState(false);
  const [pPassword, setPPassword] = useState("");

  // edit only: the portal login, which a fiche being created does not have yet
  const [editEmail, setEditEmail] = useState(editing?.email ?? "");
  const [editPassword, setEditPassword] = useState("");
  const [editRfid, setEditRfid] = useState(editing?.rfid ?? "");

  /** Le parent retenu, une fois choisi dans la liste. */
  const selectedParent = useMemo(
    () => db.parents.find((p) => p.id === parentId) ?? null,
    [db.parents, parentId],
  );
  /**
   * LES PARENTS QUE LA RECHERCHE RETIENT. Le nom, le prénom, les deux
   * téléphones et l'email sont fouillés ; les chiffres d'un numéro sont
   * comparés chiffre à chiffre, si bien que « 0555 12 34 56 » se trouve aussi
   * en tapant « 0555123456 ». Sans recherche, les premiers parents s'affichent
   * déjà — la liste ne reste jamais vide devant l'utilisateur.
   */
  const parentMatches = useMemo(() => {
    const q = parentQuery.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    const list = db.parents.filter((p) => {
      if (!q) return true;
      const name = [p.firstName, p.lastName].filter(Boolean).join(" ").toLowerCase();
      if (name.includes(q) || (p.email || "").toLowerCase().includes(q)) return true;
      if (!digits) return false;
      return [p.phone, p.phone2].some((t) => (t || "").replace(/\D/g, "").includes(digits));
    });
    return list
      .slice()
      .sort((a, b) =>
        [a.firstName, a.lastName]
          .join(" ")
          .localeCompare([b.firstName, b.lastName].join(" "), "fr"),
      )
      .slice(0, 50);
  }, [db.parents, parentQuery]);

  const nextNumber = useMemo(() => nextRegistrationNumber(db), [db.students]);
  const shownNumber = editing ? registrationNumberOf(db, editing) : nextNumber;
  const isFree = studentCase === "special";
  const isSchoolOnly = studentCase === "school_only";
  /** Cet emploi du temps est-il offert au chevalier tel que la fiche est cochée ? */
  const freeOn = (subId: string) => isFree && freeSubIds.includes(subId);
  /** L'option « club seulement » est-elle ACTIVE sur cet emploi du temps ? */
  const schoolOnlyOn = (subId: string) => isSchoolOnly && schoolOnlySubIds.includes(subId);
  /** Ce que la fiche enregistrera : rien à écrire hors du cas spécial. */
  const freeList = isFree ? subIds.filter((id) => freeSubIds.includes(id)) : undefined;
  const schoolOnlyList = isSchoolOnly
    ? subIds.filter((id) => schoolOnlySubIds.includes(id))
    : undefined;
  /**
   * Les entraîneurs que ce cas prive de paie : ceux des emplois du temps où
   * l'option est active. La liste historique `unpaidTeacherIds` reste écrite,
   * pour que tout ce qui la lit encore continue de fonctionner — mais c'est
   * bien l'emploi du temps qui décide désormais.
   */
  const derivedUnpaidTeacherIds = useMemo(() => {
    if (!isSchoolOnly) return [];
    const ids = new Set<string>(unpaidTeacherIds);
    for (const subId of schoolOnlyList ?? []) {
      const sub = subscriptions.find((x) => x.id === subId);
      const session = sub && db.sessions.find((se) => se.id === sub.sessionId);
      if (session?.teacherId) ids.add(session.teacherId);
    }
    return [...ids];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSchoolOnly, schoolOnlyList?.join("|"), unpaidTeacherIds.join("|"), subscriptions, db.sessions]);
  const paidSubIds = subIds.filter((id) => !freeOn(id));
  // Un emploi offert n’encaisse rien : il ne compte pas dans le total, même si
  // un montant y avait été saisi avant qu’on ne le passe en « offert ».
  const totalSold = paidSubIds.reduce((s, id) => s + (solds[id] || 0), 0);

  /** The day he comes in on — what the sheet was showing, or today. */
  const arrivalDay = joinDate || todayIso();

  /**
   * LES FRAIS D'INSCRIPTION NE SONT PAS DUS PAR TOUT LE MONDE.
   *
   * Le club choisit son périmètre depuis l'écran des abonnements : tous les
   * chevaliers, tout un niveau, certaines catégories, ou seulement certains emplois du
   * temps. Ici on ne fait que poser la question : parmi les emplois cochés,
   * lesquels tombent dans ce périmètre ? Aucun -> l'écran ne réclame rien, et la
   * fiche est créée sans la moindre dette d'inscription.
   */
  const feeSubIds = useMemo(
    () => registrationFeeSubIds(db, school, paidSubIds),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db.subscriptions, db.sessions, db.classes, school, paidSubIds.join("|")],
  );
  /** Le montant réclamé — 0 dès qu'aucun emploi coché n'entre dans le périmètre. */
  const feeRequired = useMemo(
    () => (isEdit ? 0 : registrationFeeFor(db, school, paidSubIds)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isEdit, db.subscriptions, db.sessions, db.classes, school, paidSubIds.join("|")],
  );
  /** Ce que la famille règle aujourd'hui, plafonné au montant réclamé. */
  const feePaid = Math.min(positiveMoney(feePaidNow), feeRequired);
  /** Ce qui reste en DETTE sur sa fiche — créer le chevalier reste toujours possible. */
  const feeDebt = positiveMoney(feeRequired - feePaid);

  /**
   * WHERE he lands on each ticked emploi: the month the group is living and the
   * séance of it held that day. Recomputed on every tick, so the recap under
   * each emploi always tells the desk what it is about to write.
   */
  const subKey = subIds.join("|");
  const joinPoints = useMemo(() => {
    const out: Record<string, { monthCode: string; slotIndex: number }> = {};
    for (const subId of subKey ? subKey.split("|") : []) {
      out[subId] = joinPointFor(db, subId, arrivalDay);
    }
    return out;
  }, [db, subKey, arrivalDay]);

  const joinPointOf = (subId: string) =>
    joinPoints[subId] ?? { monthCode: "M1", slotIndex: 0 };

  /**
   * LE PLACEMENT CHOISI, emploi par emploi : la carte du groupe et la séance de
   * cette carte où le chevalier commence. Absent = carte courante, séance du
   * jour — il commence normalement. Une séance PASSÉE laisse ses séances,
   * jusqu'à aujourd'hui, « à régulariser » au tableau de bord ou en Présences.
   */
  const [placements, setPlacements] = useState<Record<string, PlacementChoice | null>>({});
  const placementOf = (subId: string) => placements[subId] ?? null;
  const pastPlacement = (subId: string) => {
    const p = placementOf(subId);
    return !!p?.date && p.date < arrivalDay;
  };

  /** toutes les séances passées que les placements choisis laisseront à régulariser */
  const backlogTotal = isEdit
    ? 0
    : subIds.reduce(
        (n, subId) =>
          n + (pastPlacement(subId) ? placementBacklogCount(db, subId, placementOf(subId), arrivalDay) : 0),
        0,
      );

  /** LES ÉTAPES DE LA FICHE, cochées au fur et à mesure de la saisie. */
  const identityDone = !!firstName.trim() && !!lastName.trim();
  const accountDone = isEdit
    ? true
    : (!wantAccount || (!!accEmail.trim() && accPassword.length >= 6)) &&
      (parentMode !== "existing" || !!parentId) &&
      (parentMode !== "new" || !!(pFirstName.trim() || pLastName.trim()));
  const caseOptionLabel =
    STUDENT_CASE_OPTIONS.find((o) => o.value === studentCase)?.label ?? "Normal";
  const ficheSteps: FicheStep[] = [
    { key: "identite", label: "Identité", icon: UserRound, done: identityDone },
    { key: "cas", label: "Cas", icon: Ticket, done: true },
    {
      key: "groupe",
      label: "Groupe & placement",
      icon: CalendarClock,
      done: subIds.length > 0,
      warn: backlogTotal > 0,
    },
    { key: "compte", label: isEdit ? "Portail" : "Compte & famille", icon: Users, done: accountDone },
    ...(isEdit
      ? []
      : [
          {
            key: "recap",
            label: "Récapitulatif",
            icon: ClipboardCheck,
            done: identityDone && subIds.length > 0,
          },
        ]),
  ];

  const reset = () => {
    setFirstName("");
    setLastName("");
    setBirthDate("");
    setPhone("");
    setAddress("");
    setStudentCase("normal");
    setTeacherFatherId("");
    setTeacherSearch("");
    setCaseRedType("percent");
    setCaseRedSchool(0);
    setCaseRedTeacher(0);
    setCaseRedMode("seance");
    setCaseRedCarteTotals({});
    setUnpaidTeacherIds([]);
    setSubIds(defaultSubIds);
    setFreeSubIds(defaultSubIds);
    setSchoolOnlySubIds(defaultSubIds);
    setSolds({});
    setPlacements({});
    setEngagementPaidOn([]);
    setEngagementPaid({});
    setEngagementWaived([]);
    setEngagementTotal({});
    setFeePaidNow(0);
  };

  const toggleTiming = (option: ClassTimingOption) => {
    const next = toggleTimingSelection(subIds, option);
    const added = next.filter((id) => !subIds.includes(id));
    setSubIds(next);
    // Un emploi qu'on vient de cocher sur un « cas spécial » arrive OFFERT :
    // c'est ce que le cas promet, et le décocher le rend payant.
    setFreeSubIds((prev) => [...new Set([...prev, ...added])].filter((id) => next.includes(id)));
    // Même règle pour « club seulement » : l'emploi arrive avec l'option
    // ACTIVE, et la décocher le fait payer club ET entraîneur.
    setSchoolOnlySubIds((prev) =>
      [...new Set([...prev, ...added])].filter((id) => next.includes(id)),
    );
    setSolds((prev) => {
      const clean: Record<string, number> = {};
      for (const id of next) clean[id] = prev[id] ?? 0;
      return clean;
    });
    // Un emploi decoche emporte son engagement : il n'y a plus rien a regler.
    setEngagementPaidOn((prev) => prev.filter((id) => next.includes(id)));
  };

  const toggleFree = (subId: string) =>
    setFreeSubIds((prev) =>
      prev.includes(subId) ? prev.filter((id) => id !== subId) : [...prev, subId],
    );

  const toggleSchoolOnly = (subId: string) =>
    setSchoolOnlySubIds((prev) =>
      prev.includes(subId) ? prev.filter((id) => id !== subId) : [...prev, subId],
    );

  /**
   * Suggested opening solde of an emploi: the price of one of its months FOR
   * HIM. An « club seule » chevalier ne paie que la part du club, donc son carte
   * coûte cette part-là et pas le prix complet.
   */
  const suggestFor = (subId: string) => {
    const sub = subscriptions.find((s) => s.id === subId);
    if (!sub) return 0;
    const asStudent = {
      ...(editing ?? ({} as Student)),
      studentCase,
      isFree,
      freeSubscriptionIds: freeList,
      schoolOnlySubscriptionIds: schoolOnlyList,
    };
    return (
      studentMonthPrice(asStudent as Student, sub) ||
      sub.pricePerSession * cycleSizeOf(sub)
    );
  };

  /** Le TARIF d'engagement du creneau lui-meme — ce qu'il demande par defaut. */
  const engagementBaseFeeOf = (subId: string) =>
    positiveMoney(subscriptions.find((x) => x.id === subId)?.engagementFee ?? 0);

  /** L'engagement est-il DESACTIVE pour cet emploi ? (aucun frais porte) */
  const engagementWaivedOf = (subId: string) => engagementWaived.includes(subId);

  /**
   * L'engagement EFFECTIF demande au chevalier sur ce creneau :
   *  - 0 si l'option est desactivee,
   *  - le montant reduit saisi a la main (plafonne au tarif du creneau),
   *  - sinon le tarif ordinaire du creneau.
   */
  const engagementFeeOf = (subId: string) => {
    if (engagementWaivedOf(subId)) return 0;
    const base = engagementBaseFeeOf(subId);
    const custom = engagementTotal[subId];
    return custom != null ? Math.min(positiveMoney(custom), base) : base;
  };

  /** Cet engagement est-il deja porte au compte du chevalier ? (une fiche qu'on
   *  modifie ne le repaie pas) */
  const engagementAlreadyCharged = (subId: string) =>
    !!editing &&
    db.studentCharges.some(
      (c) => c.studentId === editing.id && c.origin === "engagement" && c.subscriptionId === subId,
    );

  /** Le guichet regle-t-il l'engagement de ce creneau aujourd'hui ? */
  const engagementChecked = (subId: string) => engagementPaidOn.includes(subId);

  /** Ce qui est verse dessus — plafonne au montant effectif demande. */
  const engagementAmountOf = (subId: string) =>
    Math.min(positiveMoney(engagementPaid[subId] ?? engagementFeeOf(subId)), engagementFeeOf(subId));

  /**
   * LA DÉCISION DE L'ÉCRAN SUR L'ENGAGEMENT D'UN CRÉNEAU, telle que le magasin
   * la comprend :
   *  - `null`      : désactivé (rien n'est porté, et c'est retenu sur la fiche),
   *  - un montant  : réduit, ou RÉACTIVÉ après avoir été désactivé,
   *  - `undefined` : rien de particulier — le tarif du créneau.
   */
  const engagementOverrideFor = (subId: string): number | null | undefined => {
    if (engagementWaivedOf(subId)) return null;
    if (engagementTotal[subId] != null) {
      return Math.min(positiveMoney(engagementTotal[subId]), engagementBaseFeeOf(subId));
    }
    // Désactivé sur la fiche, réactivé ici : il faut le dire explicitement.
    if (initialWaived.includes(subId)) return engagementBaseFeeOf(subId);
    return undefined;
  };

  /** Active/desactive l'engagement de ce creneau (geste commercial a la creation). */
  const toggleEngagementWaived = (subId: string) =>
    setEngagementWaived((prev) => {
      if (prev.includes(subId)) return prev.filter((id) => id !== subId);
      // On desactive : il ne se regle plus aujourd'hui non plus.
      setEngagementPaidOn((on) => on.filter((id) => id !== subId));
      return [...prev, subId];
    });

  const toggleEngagement = (subId: string) =>
    setEngagementPaidOn((prev) => {
      if (prev.includes(subId)) return prev.filter((id) => id !== subId);
      // Coche = « il paie », et le montant arrive au total. La reception le
      // corrige si la famille ne donne qu'une partie.
      setEngagementPaid((amounts) => ({
        ...amounts,
        [subId]: amounts[subId] ?? engagementFeeOf(subId),
      }));
      return [...prev, subId];
    });

  /** Ce que les engagements coutent en tout, ce qui est verse, ce qui reste du. */
  const engagementTotals = useMemo(() => {
    let due = 0;
    let paid = 0;
    for (const subId of paidSubIds) {
      const fee = engagementFeeOf(subId);
      if (fee <= 0 || engagementAlreadyCharged(subId)) continue;
      due += fee;
      if (engagementChecked(subId)) paid += engagementAmountOf(subId);
    }
    return { due, paid, rest: positiveMoney(due - paid) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    paidSubIds.join("|"),
    engagementPaidOn.join("|"),
    engagementWaived.join("|"),
    JSON.stringify(engagementPaid),
    JSON.stringify(engagementTotal),
    subscriptions,
  ]);

  /**
   * LES ENGAGEMENTS REGLES AU GUICHET, ENCAISSES DANS LA FOULEE.
   *
   * `applyEngagementCharges` vient de porter les frais au compte du chevalier ;
   * on retrouve ceux qui viennent de naitre et on verse dessus ce que la
   * famille a donne. Un versement partiel laisse le frais ouvert : c'est
   * exactement ce que fait « Dettes & frais » au comptoir, et c'est bien la
   * meme action qui l'ecrit.
   */
  const settleEngagements = async (studentId: string, day: string) => {
    const lines: { chargeId: string; amount: number }[] = [];
    const fresh = useData.getState().studentCharges;
    /** ce que la réception a annoncé avoir encaissé sur les engagements */
    let expected = 0;
    for (const subId of paidSubIds) {
      if (engagementWaivedOf(subId) || !engagementChecked(subId)) continue;
      const amount = engagementAmountOf(subId);
      if (amount <= 0) continue;
      expected += amount;
      const charge = fresh.find(
        (c) =>
          c.studentId === studentId &&
          c.origin === "engagement" &&
          c.subscriptionId === subId &&
          positiveMoney(c.amount - (c.paidAmount ?? 0)) > 0,
      );
      if (charge) lines.push({ chargeId: charge.id, amount });
    }
    if (lines.length === 0) return { paid: 0, expected };
    const res = await db.payStudentCharges({
      studentId,
      lines,
      date: day,
      description: isEdit ? "Engagement reglé (fiche modifiée)" : "Engagement reglé à l'inscription",
    });
    return { paid: res.paid ?? 0, expected };
  };

  /**
   * LE « CAS RÉDUCTION » TEL QU'IL EST ENREGISTRÉ.
   *
   * Mode « par séance » : une remise sur la part club et/ou entraîneur de chaque
   * séance (`schoolValue`/`teacherValue`). Mode « par carte » : un total de
   * carte fixé à la main, emploi par emploi — club et entraîneur s'y partagent
   * le prix au prorata, et le prix d'une séance en découle.
   */
  const buildCaseReduction = (): CaseReduction | undefined => {
    if (studentCase !== "reduction") return undefined;
    if (caseRedMode === "carte") {
      const carteTotals: Record<string, number> = {};
      for (const subId of subIds) {
        const v = caseRedCarteTotals[subId];
        if (v != null && v > 0) carteTotals[subId] = positiveMoney(v);
      }
      return {
        type: caseRedType,
        schoolValue: 0,
        teacherValue: 0,
        mode: "carte",
        carteTotals,
      };
    }
    return {
      type: caseRedType,
      schoolValue: caseRedSchool || 0,
      teacherValue: caseRedTeacher || 0,
      mode: "seance",
    };
  };

  const submit = async () => {
    // Only a name is required — the desk often registers a child before it has
    // his phone or his birth date, and both can be filled in later.
    if (!firstName.trim() && !lastName.trim()) {
      addToast({
        type: "danger",
        title: "Nom manquant",
        message: "Indiquez au moins un nom ou un prénom.",
      });
      return;
    }
    if (studentCase === "teacher_child" && !teacherFatherId) {
      addToast({
        type: "danger",
        title: "Entraîneur père",
        message: "Sélectionnez l'entraîneur père pour ce cas.",
      });
      return;
    }
    // « Club seulement » se règle désormais EMPLOI PAR EMPLOI : il suffit
    // qu'un emploi porte l'option (ou, sur une fiche sans emploi encore coché,
    // qu'un entraîneur soit listé) pour que le cas ait un sens.
    if (
      studentCase === "school_only" &&
      subIds.length > 0 &&
      (schoolOnlyList ?? []).length === 0 &&
      unpaidTeacherIds.length === 0
    ) {
      addToast({
        type: "danger",
        title: "Aucun emploi du temps concerné",
        message:
          "Activez l'option « club seulement » sur au moins un emploi du temps, " +
          "sinon le chevalier paie tout normalement.",
      });
      return;
    }

    // ---- editing an existing fiche ---------------------------------------
    if (editing) {
      setBusy(true);
      try {
        if (editEmail.trim() && editEmail.trim() !== editing.email) {
          await updateUserEmail(editing.id, editEmail.trim());
        }
        if (editPassword.trim()) {
          await resetUserPassword(editing.id, editPassword.trim());
          await setStudentPassword(editing.id, editPassword.trim());
        }

        updateItem("students", editing.id, {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          birthDate,
          phone: phone.trim(),
          phone2: phone2.trim() || undefined,
          address: address.trim() || undefined,
          email: editEmail.trim() || editing.email,
          rfid: editRfid.trim() || editing.rfid,
          isFree,
          studentCase,
          freeSubscriptionIds: freeList,
          schoolOnlySubscriptionIds: schoolOnlyList,
          enrollmentLevel: enrollLevel || undefined,
          enrollmentYear: enrollYear || undefined,
          teacherFatherId: studentCase === "teacher_child" ? teacherFatherId : undefined,
          caseReduction: buildCaseReduction(),
          unpaidTeacherIds:
            studentCase === "school_only" ? derivedUnpaidTeacherIds : undefined,
        });

        // Emplois du temps cochés/décochés : il ENTRE là où en est le groupe
        // aujourd'hui, et il en SORT sans rien perdre de son historique.
        for (const subId of subIds) {
          if (editing.subscriptionIds.includes(subId)) continue;
          // Un créneau qui ARRIVE porte son engagement — avec ce que l'écran en a
          // décidé (désactivé, réduit), et non le tarif plein d'office.
          await subscribeStudent({
            studentId: editing.id,
            subscriptionId: subId,
            date: arrivalDay,
            engagementOverride: engagementOverrideFor(subId),
          });
        }
        for (const subId of editing.subscriptionIds) {
          if (subIds.includes(subId)) continue;
          await unsubscribeStudent(editing.id, subId);
        }

        // Un montant saisi ici est un VERSEMENT de plus, jamais une réécriture
        // de ce qui a déjà été encaissé. Un emploi offert n’encaisse rien.
        for (const subId of paidSubIds) {
          const amount = Math.max(0, Math.round(solds[subId] || 0));
          if (amount <= 0) continue;
          await addSold({
            studentId: editing.id,
            subscriptionId: subId,
            amount,
            monthCode: joinPointOf(subId).monthCode,
            description: `Solde versé (${subLabel(subId)})`,
          });
        }

        /**
         * L'ENGAGEMENT D'UN CRÉNEAU QU'IL SUIVAIT DÉJÀ.
         *
         * C'était LA faille : la fiche rouverte proposait « Engagement payé »
         * sur un créneau dont l'engagement n'avait jamais été porté (désactivé à
         * la création, ou tarif fixé après coup). On saisissait le montant,
         * on enregistrait… et le règlement cherchait un frais qui n'existait
         * pas : rien n'était écrit — ni versement, ni caisse — et la fiche
         * disait « enregistrée ». Le frais est maintenant porté D'ABORD, avec ce
         * que l'écran en a décidé, puis le versement s'encaisse dessus.
         *
         * Un créneau qu'on n'a pas touché ici (rien coché, montant inchangé)
         * n'est pas engagé en douce : rouvrir une fiche pour corriger un numéro
         * ne crée pas de dette.
         */
        const existingToEngage = subIds.filter(
          (subId) =>
            editing.subscriptionIds.includes(subId) &&
            !engagementAlreadyCharged(subId) &&
            engagementBaseFeeOf(subId) > 0 &&
            (engagementChecked(subId) ||
              engagementTotal[subId] != null ||
              engagementWaivedOf(subId) !== initialWaived.includes(subId)),
        );
        if (existingToEngage.length > 0) {
          const overrides: Record<string, number | null | undefined> = {};
          for (const subId of existingToEngage) {
            const o = engagementOverrideFor(subId);
            // Coché « payé » sans montant modifié : le tarif du créneau, dit
            // explicitement pour qu'un ancien « désactivé » soit bien levé.
            overrides[subId] = o === undefined ? engagementBaseFeeOf(subId) : o;
          }
          await db.applyEngagementCharges(editing.id, existingToEngage, arrivalDay, overrides);
        }

        // Ce que la famille verse sur ces engagements s'encaisse ici — et entre
        // dans la caisse, avec son reçu dans l'historique du chevalier.
        const engagementSettled = await settleEngagements(editing.id, arrivalDay);

        // Jamais plus de « Fiche enregistrée » sur un versement qui n'a pas été
        // écrit : si une part de ce qui a été annoncé n'a pas pu être encaissée,
        // on le dit, montant à l'appui.
        if (engagementSettled.expected > engagementSettled.paid + 0.001) {
          addToast({
            type: "warning",
            title: "Engagement non encaissé en totalité",
            message: `${formatDA(engagementSettled.paid)} encaissés sur ${formatDA(
              engagementSettled.expected,
            )} annoncés — le reste n'était pas dû sur ces créneaux. Vérifiez dans « Payer & recharger ».`,
            studentName: `${firstName} ${lastName}`,
          });
        }

        const extras = [
          totalSold > 0 ? `${formatDA(totalSold)} versés sur les soldes` : "",
          engagementSettled.paid > 0
            ? `engagement ${formatDA(engagementSettled.paid)} encaissé (caisse)`
            : "",
        ].filter(Boolean);
        addToast({
          type: "success",
          title: "Fiche enregistrée",
          message: `${subIds.length} emploi(s) du temps${extras.length ? ` · ${extras.join(" · ")}` : ""}.`,
          studentName: `${firstName} ${lastName}`,
        });
        setBusy(false);
        onClose();
      } catch (err) {
        setBusy(false);
        addToast({
          type: "danger",
          title: "Erreur",
          message: err instanceof Error ? err.message : "Erreur lors de l'enregistrement.",
        });
      }
      return;
    }

    /**
     * CE QUI EST REFUSÉ AVANT D'ÉCRIRE QUOI QUE CE SOIT.
     *
     * Un compte à moitié saisi ne doit pas produire une fiche à moitié créée :
     * les deux comptes — celui du chevalier et celui du parent — sont donc
     * contrôlés AVANT la première écriture, pas au milieu.
     */
    if (wantAccount) {
      if (!accEmail.trim()) {
        addToast({
          type: "danger",
          title: "Compte incomplet",
          message:
            "Saisissez l'email de connexion du chevalier, ou décochez la création du compte.",
        });
        return;
      }
      if (accPassword.length < 6) {
        addToast({
          type: "danger",
          title: "Mot de passe trop court",
          message: "Le mot de passe du chevalier doit contenir au moins 6 caractères.",
        });
        return;
      }
    }
    if (parentMode === "new") {
      if (!pFirstName.trim() && !pLastName.trim()) {
        addToast({
          type: "danger",
          title: "Parent incomplet",
          message: "Indiquez au moins un nom ou un prénom pour le parent.",
        });
        return;
      }
      if (pWantAccount) {
        if (!pEmail.trim()) {
          addToast({
            type: "danger",
            title: "Compte parent incomplet",
            message:
              "Saisissez l'email de connexion du parent, ou décochez la création de son compte.",
          });
          return;
        }
        if (pPassword.length < 6) {
          addToast({
            type: "danger",
            title: "Mot de passe trop court",
            message: "Le mot de passe du parent doit contenir au moins 6 caractères.",
          });
          return;
        }
      }
    }

    // L'email de la FICHE n'est pas forcément celui d'un compte : sans compte,
    // il reste un moyen de joindre la famille, et rien de plus.
    const email = wantAccount ? accEmail.trim().toLowerCase() : "";
    const password = accPassword;
    const rfid = uid("rfid");

    const subscriptionDates: Record<string, SubscriptionDates> = {};
    for (const subId of subIds) {
      if (!subscriptions.some((s) => s.id === subId)) continue;
      const point = joinPointOf(subId);
      subscriptionDates[subId] = {
        subscribedAt: todayIso(),
        startDate: arrivalDay,
        joinMonthCode: point.monthCode,
        joinSlotIndex: point.slotIndex,
        // Placé sur une carte / séance PASSÉE : la fenêtre jusqu'à aujourd'hui
        // reste à régulariser (rien de débité, ni présence ni absence).
        ...(isEdit ? {} : placementDates(db, subId, placementOf(subId), arrivalDay)),
      };
    }
    /**
     * Les frais d'inscription ne sont dus que si DEUX conditions tiennent :
     *  - le chevalier paie quelque chose (un cas entièrement offert ne les doit pas),
     *  - l'un de ses emplois du temps entre dans le périmètre choisi par
     *    le club (tous, un niveau, des catégories, des emplois précis).
     *
     * Ce que la famille verse aujourd'hui les solde d'autant ; le reste part en
     * DETTE sur sa fiche, et la création n'est jamais bloquée pour autant.
     */
    const registrationDue = feeDebt;

    setBusy(true);
    try {
      /**
       * L'IDENTIFIANT DE LA FICHE.
       *
       * Avec un compte, c'est celui du COMPTE : c'est ce qui relie une session
       * ouverte à ses données. Sans compte, la fiche fabrique le sien — et la
       * base l'accepte, sa colonne est du texte précisément pour cela.
       */
      const studentId = wantAccount
        ? (
            await createRoleUser({
              role: "student",
              email,
              password,
              firstName,
              lastName,
              phone,
              birthDate,
              rfid,
              isFree,
              subscriptionIds: subIds,
              registrationDue,
            })
          ).id
        : uid("stu");

      /**
       * LE PARENT, ÉCRIT AVANT LA FICHE DE L'ENFANT.
       *
       * Son identifiant est nécessaire pour poser `parentId` sur le chevalier.
       * Un parent existant est repris tel quel ; un parent nouveau naît ici,
       * avec ou sans compte de connexion selon ce qui a été coché.
       */
      let linkedParentId = parentMode === "existing" ? parentId : "";
      if (parentMode === "new") {
        const parentBase = {
          firstName: pFirstName.trim(),
          lastName: pLastName.trim(),
          phone: pPhone.trim(),
          email: pEmail.trim(),
        };
        linkedParentId = pWantAccount
          ? (
              await createRoleUser({
                role: "parent",
                email: pEmail.trim().toLowerCase(),
                password: pPassword,
                firstName: parentBase.firstName,
                lastName: parentBase.lastName,
                phone: parentBase.phone,
              })
            ).id
          : uid("par");
        push("parents", { id: linkedParentId, ...parentBase, childIds: [studentId] });
      }

      const student: Student = {
        id: studentId,
        registrationNumber: nextNumber,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        birthDate,
        phone: phone.trim(),
        phone2: phone2.trim() || undefined,
        address: address.trim() || undefined,
        email,
        rfid,
        isFree,
        studentCase,
        freeSubscriptionIds: freeList,
        schoolOnlySubscriptionIds: schoolOnlyList,
        enrollmentLevel: enrollLevel || undefined,
        enrollmentYear: enrollYear || undefined,
        teacherFatherId: studentCase === "teacher_child" ? teacherFatherId : undefined,
        caseReduction: buildCaseReduction(),
        unpaidTeacherIds:
          studentCase === "school_only" ? derivedUnpaidTeacherIds : undefined,
        subscriptionIds: subIds,
        subscriptionDates,
        registrationDue,
        parentId: linkedParentId || undefined,
      };
      push("students", student);

      // Un parent DÉJÀ EN BASE doit voir le nouvel enfant apparaître chez lui :
      // le lien se pose des deux côtés, sinon son portail reste vide.
      if (parentMode === "existing" && linkedParentId) {
        const parent = db.parents.find((x) => x.id === linkedParentId);
        if (parent && !parent.childIds.includes(studentId)) {
          updateItem("parents", linkedParentId, {
            childIds: [...parent.childIds, studentId],
          });
        }
      }

      // Le mot de passe n'est mémorisé que s'il y a un compte à ouvrir avec.
      if (wantAccount) await setStudentPassword(studentId, password);

      /**
       * L'ENGAGEMENT DE CHAQUE CRÉNEAU REJOINT.
       *
       * La création écrit `subscriptionIds` directement, sans passer par
       * `subscribeStudent` : le frais d'entrée de chaque emploi du temps doit
       * donc être porté ici, faute de quoi un chevalier créé de zéro
       * n'en devrait aucun là où un chevalier inscrit après coup les devrait
       * tous. Les emplois OFFERTS sont sautés par l'action elle-même.
       */
      // Les réglages d'engagement de la création, emploi par emploi : désactivé
      // (null, aucun frais porté) ou réduit (un montant, au lieu du tarif).
      const engagementOverrides: Record<string, number | null> = {};
      for (const subId of subIds) {
        const o = engagementOverrideFor(subId);
        if (o !== undefined) engagementOverrides[subId] = o;
      }
      const engagements = await db.applyEngagementCharges(
        studentId,
        subIds,
        arrivalDay,
        engagementOverrides,
      );
      // Ce que la famille verse DESSUS, dans le meme geste : le reste part en
      // dette sur sa fiche et continue d'alerter jusqu'a ce qu'il soit solde.
      const engagementSettled = await settleEngagements(studentId, arrivalDay);
      if (engagementSettled.expected > engagementSettled.paid + 0.001) {
        addToast({
          type: "warning",
          title: "Engagement non encaissé en totalité",
          message: `${formatDA(engagementSettled.paid)} encaissés sur ${formatDA(
            engagementSettled.expected,
          )} annoncés. Vérifiez dans « Payer & recharger ».`,
          studentName: `${firstName} ${lastName}`,
        });
      }

      // L'AVANCE est créditée sur son propre emploi, à la carte où le chevalier ENTRE :
      // un enfant inscrit en M2 paie pour M2, jamais pour une carte qu'il a
      // manqué. Chaque versement laisse sa trace dans la caisse et dans
      // l'historique des paiements du chevalier, comme n'importe quel autre.
      // Les emplois offerts sont sautés : il n'y a rien à encaisser dessus.
      const advanceLines: SoldReceiptLine[] = [];
      for (const subId of paidSubIds) {
        const amount = Math.max(0, Math.round(solds[subId] || 0));
        if (amount <= 0) continue;
        const code = joinPointOf(subId).monthCode;
        const res = await addSold({
          studentId,
          subscriptionId: subId,
          amount,
          monthCode: code,
          description: `Avance à l'inscription (${subLabel(subId)})`,
        });
        advanceLines.push({
          label: subLabel(subId),
          monthCode: res.monthCode ?? code,
          amount,
          balanceAfter: res.balance ?? amount,
        });
      }

      // Les frais réglés au guichet entrent en caisse comme n'importe quelle
      // recette, avec leur propre ligne dans l'historique du chevalier.
      if (feePaid > 0) {
        db.cashMove(
          "deposit",
          feePaid,
          `Frais d'inscription — ${firstName} ${lastName} (N° ${nextNumber})`,
          todayIso(),
        );
      }

      addToast({
        type: "success",
        title: `Chevalier créé — N° ${nextNumber}`,
        message:
          subIds.length > 0
            ? `${subIds.length} emploi(s) du temps · ${formatDA(totalSold)} versés · inscrit à partir de ${
                joinPointOf(subIds[0]).monthCode
              } · séance ${joinPointOf(subIds[0]).slotIndex + 1}.` +
              (engagements.written > 0
                ? ` Engagement de ${formatDA(engagements.total)} porté à sa fiche` +
                  (engagementSettled.paid > 0
                    ? ` — ${formatDA(engagementSettled.paid)} réglés, reste ${formatDA(
                        Math.max(0, engagements.total - engagementSettled.paid),
                      )}.`
                    : ".")
                : "")
            : "Aucun emploi du temps pour le moment.",
        studentName: `${firstName} ${lastName}`,
      });

      // PLACÉ SUR DES SÉANCES PASSÉES : la réception doit les régulariser.
      const backlog = subIds
        .filter((subId) => pastPlacement(subId))
        .map((subId) => ({
          subId,
          n: placementBacklogCount(db, subId, placementOf(subId), arrivalDay),
        }))
        .filter((b) => b.n > 0);
      if (backlog.length > 0) {
        addToast({
          type: "warning",
          title: "Séances à régulariser",
          message: `Vous devez régler les présences et absences de ce chevalier pour les séances précédentes : ${backlog
            .map((b) => `${subLabel(b.subId)} — ${b.n} séance(s)`)
            .join(" · ")}. Elles ne débitent rien tant qu'elles ne sont pas pointées — régularisez-les depuis le tableau de bord ou l'écran Présences.`,
          studentName: `${firstName} ${lastName}`,
        });
      }

      const voucher = inscriptionVoucherHtml(db, {
        student,
        language,
        registrationFee: feeRequired,
        lines: subIds.map((subId) => {
          const sub = subscriptions.find((s) => s.id === subId);
          const offered = freeOn(subId);
          return {
            // Le bon d'inscription dit ce que la famille paie réellement :
            // un emploi offert y apparaît à 0 DA et le dit en toutes lettres.
            label: offered ? `${subLabel(subId)} (offert)` : subLabel(subId),
            monthSeances: cycleSizeOf(sub),
            unitPrice: offered ? 0 : sub?.pricePerSession ?? 0,
            sold: offered ? 0 : Math.max(0, Math.round(solds[subId] || 0)),
            monthCode: joinPointOf(subId).monthCode,
          };
        }),
      });

      // De l'argent a changé de main : il lui faut sa propre pièce, offerte
      // AVANT le bon d'inscription. C'est ce reçu-là que la famille repart avec.
      onPrintOffers([
        ...(advanceLines.length > 0
          ? [
              {
                html: soldReceiptHtml(db, {
                  student,
                  language,
                  title: "Reçu d'avance — inscription",
                  lines: advanceLines,
                  note:
                    registrationDue > 0
                      ? `Frais d'inscription de ${formatDA(registrationDue)} portés à sa fiche, à régler séparément.`
                      : undefined,
                }),
                question: `Imprimer le reçu de l'avance de ${formatDA(totalSold)} ?`,
              },
            ]
          : []),
        { html: voucher, question: "Imprimer le bon d'inscription du chevalier ?" },
      ]);

      onCreated?.(student);
      setBusy(false);
      reset();
      onClose();
    } catch (err) {
      setBusy(false);
      addToast({
        type: "danger",
        title: "Erreur",
        message: err instanceof Error ? err.message : "Erreur lors de la création.",
      });
    }
  };

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={isEdit ? "Modifier le chevalier" : "Nouveau chevalier"}
        wide
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
              <Badge tone={identityDone ? "success" : "warning"}>
                {identityDone ? "Identité ✓" : "Nom à saisir"}
              </Badge>
              <Badge tone="primary">{subIds.length} emploi(s)</Badge>
              {totalSold > 0 && <Badge tone="success">{formatDA(totalSold)}</Badge>}
              {backlogTotal > 0 && <Badge tone="warning">{backlogTotal} à régulariser</Badge>}
            </span>
            <span className="flex gap-2">
              <Button variant="outline" onClick={onClose} disabled={busy}>
                Annuler
              </Button>
              <Button variant="accent" onClick={submit} disabled={busy} className="gap-2">
                <Check className="h-4 w-4" />
                {busy
                  ? isEdit
                    ? "Enregistrement…"
                    : "Création…"
                  : isEdit
                    ? "Enregistrer les modifications"
                    : "Créer le chevalier"}
              </Button>
            </span>
          </div>
        }
      >
        <div className="space-y-4">
          <FicheHero
            name={`${firstName} ${lastName}`}
            number={shownNumber}
            isEdit={isEdit}
            chips={
              <>
                <HeroChip>{caseOptionLabel}</HeroChip>
                <HeroChip tone={subIds.length > 0 ? "gold" : "plain"}>
                  <BookOpen className="h-3 w-3" /> {subIds.length} emploi(s) du temps
                </HeroChip>
                {totalSold > 0 && (
                  <HeroChip tone="gold">
                    <Wallet className="h-3 w-3" /> {formatDA(totalSold)} versés
                  </HeroChip>
                )}
                {backlogTotal > 0 && (
                  <HeroChip tone="warn">
                    <CalendarClock className="h-3 w-3" /> {backlogTotal} séance(s) à régulariser
                  </HeroChip>
                )}
              </>
            }
          />

          <FicheStepper steps={ficheSteps} />

          <FicheSection
            id="identite"
            step={1}
            icon={UserRound}
            title="Identité"
            subtitle="Le nom suffit pour créer la fiche — le reste est facultatif."
            tone="primary"
            done={identityDone}
          >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-muted">Prénom</label>
                  <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="Amine" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-muted">Nom</label>
                  <Input value={lastName} onChange={(e) => setLastName(e.target.value)} placeholder="Benali" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-muted">
                    Téléphone (optionnel)
                  </label>
                  <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0555 12 34 56" />
                </div>
                {/* Le second numéro : la mère, l'oncle, le voisin — celui qu'on
                    compose quand le premier ne répond pas. Jamais exigé. */}
                <div>
                  <label className="mb-1 block text-xs font-semibold text-muted">
                    Deuxième téléphone (optionnel)
                  </label>
                  <Input
                    value={phone2}
                    onChange={(e) => setPhone2(e.target.value)}
                    placeholder="0661 98 76 54"
                  />
                  <p className="mt-1 text-[10px] text-muted">
                    Numéro de secours — il s&apos;affiche sur la fiche du chevalier à côté du
                    premier.
                  </p>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-muted">
                    Date de naissance (optionnel)
                  </label>
                  <Input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
                </div>
                {/* L'ADRESSE — facultative. Elle ne commande rien : ni tarif, ni
                    groupe, ni document. Elle sert à retrouver une famille. */}
                <div>
                  <label className="mb-1 block text-xs font-semibold text-muted">
                    Adresse (optionnel)
                  </label>
                  <Input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Cité, rue, ville"
                  />
                </div>
              </div>
          </FicheSection>

          <FicheSection
            id="cas"
            step={2}
            icon={Ticket}
            title="Cas du chevalier"
            subtitle="Comment il paie : normal, offert, fils d'entraîneur, réduction ou club seulement."
            tone="accent"
            done
            aside={<Badge tone="accent">{caseOptionLabel}</Badge>}
          >
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {STUDENT_CASE_OPTIONS.map((opt) => {
                  const meta = CASE_META[opt.value];
                  const on = studentCase === opt.value;
                  const Icon = meta.icon;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setStudentCase(opt.value)}
                      aria-pressed={on}
                      className={`flex cursor-pointer flex-col items-start gap-1 rounded-xl border p-2.5 text-start transition-all ${
                        on
                          ? "border-accent bg-accent-wash/70 ring-2 ring-accent/30"
                          : "border-line bg-surface hover:-translate-y-0.5 hover:border-accent/40"
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                          on ? "bg-gradient-accent text-[#241a05]" : "bg-primary-50 text-primary"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <strong className={`text-[11px] ${on ? "text-accent-ink" : "text-ink"}`}>
                        {opt.label}
                      </strong>
                      <span className="text-[9px] leading-snug text-muted">{meta.hint}</span>
                    </button>
                  );
                })}
              </div>

              {studentCase === "special" && (
                <p className="rounded-lg bg-primary-50/50 p-2 text-[10px] leading-relaxed text-muted">
                  Études gratuites, <strong className="text-ink">emploi du temps par emploi du
                  temps</strong> : chaque emploi coché ci-dessous arrive « Offert » — ni le club
                  ni l&apos;entraîneur ne sont payés pour lui. Décochez « Offert » sur un emploi et
                  le chevalier le paie normalement.
                  {subIds.length > 0 && (
                    <>
                      {" "}
                      <strong className="text-primary">
                        {freeList?.length ?? 0} offert(s)
                      </strong>{" "}
                      · <strong className="text-ink">{paidSubIds.length} payant(s)</strong>.
                    </>
                  )}
                </p>
              )}

              {studentCase === "school_only" && (
                <p className="rounded-lg bg-warning/10 p-2 text-[10px] leading-relaxed text-muted">
                  Seule le club est payée, <strong className="text-ink">emploi du temps par
                  emploi du temps</strong> : chaque emploi coché plus bas arrive avec l&apos;option
                  ACTIVE — la famille n&apos;y verse que la part du club, l&apos;entraîneur
                  n&apos;est pas payé pour lui et le chevalier ne figure même pas sur son écran de
                  paie pour cet emploi. Désactivez-la sur un emploi et tout s&apos;y calcule
                  normalement.
                  {subIds.length > 0 && (
                    <>
                      {" "}
                      <strong className="text-warning">
                        {schoolOnlyList?.length ?? 0} emploi(s) « club seule »
                      </strong>{" "}
                      ·{" "}
                      <strong className="text-ink">
                        {subIds.length - (schoolOnlyList?.length ?? 0)} normal(aux)
                      </strong>
                      .
                    </>
                  )}
                </p>
              )}

              {(studentCase === "teacher_child" || studentCase === "school_only") && (
                <div className="space-y-1.5">
                  <p className="text-[10px] text-muted">
                    {studentCase === "teacher_child"
                      ? "Le club est payée sur le salaire de l'entraîneur père."
                      : "Facultatif : des entraîneurs qui ne seront JAMAIS payés pour ce chevalier, même hors des emplois cochés ci-dessous."}
                  </p>
                  <Input
                    value={teacherSearch}
                    onChange={(e) => setTeacherSearch(e.target.value)}
                    placeholder="Rechercher un entraîneur…"
                  />
                  <div className="max-h-32 space-y-1 overflow-y-auto">
                    {teachers
                      .filter((t) =>
                        `${t.firstName} ${t.lastName}`.toLowerCase().includes(teacherSearch.toLowerCase()),
                      )
                      .map((t) => {
                        const picked =
                          studentCase === "teacher_child"
                            ? teacherFatherId === t.id
                            : unpaidTeacherIds.includes(t.id);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() =>
                              studentCase === "teacher_child"
                                ? setTeacherFatherId(t.id)
                                : setUnpaidTeacherIds(
                                    picked
                                      ? unpaidTeacherIds.filter((id) => id !== t.id)
                                      : [...unpaidTeacherIds, t.id],
                                  )
                            }
                            className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${
                              picked
                                ? "border-primary bg-primary text-white"
                                : "border-line bg-surface text-ink hover:bg-primary-50"
                            }`}
                          >
                            <span>
                              {t.firstName} {t.lastName}
                            </span>
                            {picked && <Check className="h-3.5 w-3.5" />}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              {studentCase === "reduction" && (
                <div className="space-y-2.5">
                  {/* LE MODE DE LA RÉDUCTION : par séance (remise) ou par carte
                      (un total de carte fixé à la main, plus bas sur chaque
                      emploi du temps). */}
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        {
                          value: "seance" as const,
                          icon: Percent,
                          title: "Par séance",
                          hint: "Une remise sur la part club et/ou entraîneur de chaque séance.",
                        },
                        {
                          value: "carte" as const,
                          icon: Ticket,
                          title: "Par carte",
                          hint: "Un prix de carte fixé à la main, par emploi du temps — club & entraîneur recalculés.",
                        },
                      ]
                    ).map((m) => {
                      const on = caseRedMode === m.value;
                      const MIcon = m.icon;
                      return (
                        <button
                          key={m.value}
                          type="button"
                          onClick={() => setCaseRedMode(m.value)}
                          aria-pressed={on}
                          className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-start transition-all ${
                            on
                              ? "border-accent bg-accent-wash/70 ring-2 ring-accent/30"
                              : "border-line bg-surface hover:border-accent/40"
                          }`}
                        >
                          <span
                            className={`flex items-center gap-1.5 text-[11px] font-bold ${
                              on ? "text-accent-ink" : "text-ink"
                            }`}
                          >
                            <MIcon className="h-3.5 w-3.5" /> {m.title}
                          </span>
                          <span className="text-[9px] leading-snug text-muted">{m.hint}</span>
                        </button>
                      );
                    })}
                  </div>

                  {caseRedMode === "seance" ? (
                    <>
                      <div className="flex gap-2">
                        {(["percent", "amount"] as DiscountType[]).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setCaseRedType(t)}
                            className={`flex-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                              caseRedType === t
                                ? "border-primary bg-primary text-white"
                                : "border-line bg-surface text-ink"
                            }`}
                          >
                            {t === "percent" ? "Pourcentage (%)" : "Montant fixe (DA)"}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[10px] font-semibold text-muted">
                            Part club ({caseRedType === "percent" ? "%" : "DA"})
                          </label>
                          <Input
                            type="number"
                            min={0}
                            value={caseRedSchool || ""}
                            onChange={(e) => setCaseRedSchool(Math.max(0, Number(e.target.value) || 0))}
                            placeholder="0"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[10px] font-semibold text-muted">
                            Part entraîneur ({caseRedType === "percent" ? "%" : "DA"})
                          </label>
                          <Input
                            type="number"
                            min={0}
                            value={caseRedTeacher || ""}
                            onChange={(e) => setCaseRedTeacher(Math.max(0, Number(e.target.value) || 0))}
                            placeholder="0"
                          />
                        </div>
                      </div>
                    </>
                  ) : (
                    <p className="rounded-lg bg-accent-wash/40 p-2 text-[10px] leading-relaxed text-muted">
                      Choisissez l&apos;emploi du temps plus bas (étape «&nbsp;Groupe, carte &amp;
                      séance&nbsp;») : vous y fixerez le <strong className="text-ink">prix total de
                      la carte</strong> de ce chevalier. La <strong className="text-ink">part du
                      club</strong> et la <strong className="text-ink">part de l&apos;entraîneur</strong>{" "}
                      se recalculent automatiquement, et le prix d&apos;une séance en découle —
                      présences, soldes et paie compris.
                    </p>
                  )}

                  <p className="flex items-start gap-1.5 rounded-lg border border-accent/30 bg-accent-wash/20 p-2 text-[9.5px] leading-relaxed text-muted">
                    <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-accent-ink" />
                    <span>
                      <strong className="text-ink">Engagement&nbsp;:</strong> plus bas, sur chaque
                      emploi du temps, vous pouvez <strong className="text-ink">réduire</strong> le
                      montant de l&apos;engagement de ce chevalier, ou le{" "}
                      <strong className="text-ink">désactiver</strong> entièrement.
                    </span>
                  </p>
                </div>
              )}
          </FicheSection>

          <FicheSection
            id="groupe"
            step={3}
            icon={CalendarClock}
            title="Groupe, carte & séance"
            subtitle={
              isEdit
                ? "Ses emplois du temps et le solde de chacun."
                : "Choisissez l'emploi du temps, puis la carte et la séance où il commence, et son avance."
            }
            tone={backlogTotal > 0 ? "warning" : "success"}
            done={subIds.length > 0}
            aside={
              <>
                <Badge tone={subIds.length > 0 ? "success" : "neutral"}>
                  {subIds.length} sélectionné(s)
                </Badge>
                {backlogTotal > 0 && <Badge tone="warning">{backlogTotal} à régulariser</Badge>}
              </>
            }
          >

              {isEdit && (
                <p className="text-[10px] leading-relaxed text-muted">
                  Le tableau ci-dessous rappelle sa <strong>catégorie</strong>, son{" "}
                  <strong>année</strong> et les <strong>emplois du temps</strong> qu&apos;il suit,
                  avec le solde de chacun. Retirez-en un, cochez-en un autre dans la liste, puis{" "}
                  <strong>Enregistrer les modifications</strong> : ce qui part est désinscrit sans
                  rien perdre de son historique, ce qui arrive l&apos;inscrit là où en est le groupe.
                </p>
              )}

              <ClassTimingPicker
                selectedSubIds={subIds}
                onToggle={toggleTiming}
                student={editing}
                savedSubIds={editing?.subscriptionIds}
                showCurrent
                /* Les CATÉGORIES ouvertes sont retenues même sans créneau coché :
                   une fiche créée « les 8-10 ans, on verra l'horaire plus tard »
                   rouvre sur cette catégorie, et non sur une autre au hasard. */
                initialClassIds={defaultClassIds}
                onScopeChange={(scope: TimingScope) => {
                  setEnrollLevel(scope.classIds[0] ?? "");
                  setEnrollYear("");
                }}
              />

              {subIds.length > 0 && (
                <div className="space-y-2">
                  <span className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-muted">
                    <Wallet className="h-3 w-3" />{" "}
                    {isEdit
                      ? "Solde à AJOUTER sur chaque emploi du temps (laisser 0 pour ne rien encaisser)"
                      : "Avance versée pour chaque emploi du temps (laisser 0 s'il ne paie rien aujourd'hui)"}
                  </span>
                  {subIds.map((subId) => {
                    const sub = subscriptions.find((s) => s.id === subId);
                    const offered = freeOn(subId);
                    const suggestion = offered ? 0 : suggestFor(subId);
                    const listUnit = sub?.pricePerSession ?? 0;
                    const unit = offered ? 0 : listUnit;
                    const paid = solds[subId] || 0;
                    const seances = unit > 0 ? Math.floor(paid / unit) : 0;
                    const point = joinPointOf(subId);
                    return (
                      <div
                        key={subId}
                        className={`relative overflow-hidden rounded-2xl border p-3 ps-4 card-shadow ${
                          offered
                            ? "border-success/40 bg-success/5"
                            : pastPlacement(subId)
                              ? "border-warning/45 bg-surface"
                              : "border-accent/30 bg-surface"
                        }`}
                      >
                        <span
                          aria-hidden
                          className={`absolute inset-y-0 start-0 w-1 ${
                            offered ? "bg-success" : pastPlacement(subId) ? "bg-warning" : "bg-gradient-accent"
                          }`}
                        />
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <strong className="block font-display text-[13px] text-ink">{subLabel(subId)}</strong>
                            <span className="text-[10px] text-muted">
                              {cycleSizeOf(sub)} séances / carte ·{" "}
                              {offered ? (
                                <>
                                  <span className="line-through">{formatDA(listUnit)}</span>{" "}
                                  <strong className="text-success">offert</strong>
                                </>
                              ) : (
                                <>
                                  séance à {formatDA(unit)}
                                  {suggestion > 0 ? ` · carte à ${formatDA(suggestion)}` : ""}
                                </>
                              )}
                            </span>
                            <Badge
                              tone={pastPlacement(subId) ? "warning" : "primary"}
                              className="mt-1 text-[9px]"
                            >
                              {isEdit && editing?.subscriptionIds.includes(subId)
                                ? `Déjà inscrit · solde ${formatDA(soldFor(db, editing.id, subId))}`
                                : pastPlacement(subId)
                                  ? `Placé en ${carteShort(placementOf(subId)!.carteCode)} · séance ${placementOf(subId)!.seance + 1}`
                                  : `Entre en ${carteShort(point.monthCode)} · séance ${point.slotIndex + 1}`}
                            </Badge>
                          </div>
                          <button
                            onClick={() => setSubIds(subIds.filter((id) => id !== subId))}
                            className="shrink-0 text-muted hover:text-danger"
                            title="Retirer cet emploi du temps"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {/* LE PLACEMENT : la carte du groupe (courante ou précédente) et
                            la séance de cette carte où il commence. */}
                        {!isEdit && (
                          <PlacementPicker
                            subscriptionId={subId}
                            arrivalDay={arrivalDay}
                            value={placementOf(subId)}
                            onChange={(choice) =>
                              setPlacements((prev) => ({ ...prev, [subId]: choice }))
                            }
                          />
                        )}

                        {/* « Club seulement », emploi par emploi — active par défaut.
                            Exactement la même mécanique que la gratuité : ce qui est
                            activé ici ne paie que le club et disparaît de la fiche de
                            paie de l'entraîneur ; ce qui ne l'est pas se calcule
                            normalement, et le chevalier y apparaît comme tout le monde. */}
                        {isSchoolOnly && (
                          <label
                            className={`mt-2 flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-1.5 transition-colors ${
                              schoolOnlyOn(subId)
                                ? "border-warning/50 bg-warning/10"
                                : "border-line bg-canvas/40"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={schoolOnlyOn(subId)}
                              onChange={() => toggleSchoolOnly(subId)}
                              className="mt-0.5 h-4 w-4 shrink-0"
                            />
                            <span className="min-w-0">
                              <strong
                                className={`flex items-center gap-1 text-[11px] ${
                                  schoolOnlyOn(subId) ? "text-warning" : "text-ink"
                                }`}
                              >
                                <Building2 className="h-3 w-3" />
                                {schoolOnlyOn(subId)
                                  ? "Paiement à LE CLUB SEULEMENT"
                                  : "Paiement NORMAL (club + entraîneur)"}
                              </strong>
                              <span className="block text-[9px] leading-relaxed text-muted">
                                {schoolOnlyOn(subId) ? (
                                  <>
                                    La famille ne verse que la part du club (
                                    <strong className="text-ink">
                                      {formatDA(schoolPerSeanceOf(sub))}
                                    </strong>{" "}
                                    la séance au lieu de {formatDA(sub?.pricePerSession ?? 0)}).
                                    L&apos;entraîneur n&apos;est pas payé pour ce chevalier, et
                                    le chevalier <strong className="text-ink">n&apos;apparaît pas</strong>{" "}
                                    sur son écran de paie pour cet emploi du temps.
                                  </>
                                ) : (
                                  <>
                                    Le chevalier paie le tarif entier —{" "}
                                    <strong className="text-ink">
                                      {formatDA(sub?.pricePerSession ?? 0)}
                                    </strong>{" "}
                                    la séance — et l&apos;entraîneur touche sa part
                                    ({formatDA(teacherPerSeanceOf(sub))} / séance). Il figure sur
                                    l&apos;écran de paie de cet entraîneur.
                                  </>
                                )}
                              </span>
                            </span>
                          </label>
                        )}

                        {/* La gratuité, emploi par emploi — cochée par défaut */}
                        {isFree && (
                          <label
                            className={`mt-2 flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-1.5 transition-colors ${
                              offered ? "border-success/40 bg-success/10" : "border-line bg-canvas/40"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={offered}
                              onChange={() => toggleFree(subId)}
                              className="mt-0.5 h-4 w-4 shrink-0"
                            />
                            <span className="min-w-0">
                              <strong
                                className={`flex items-center gap-1 text-[11px] ${
                                  offered ? "text-success" : "text-ink"
                                }`}
                              >
                                <Gift className="h-3 w-3" />
                                {offered ? "Emploi du temps OFFERT" : "Emploi du temps PAYANT"}
                              </strong>
                              <span className="block text-[9px] leading-relaxed text-muted">
                                {offered
                                  ? "L’chevalier ne paie rien pour cet emploi : ni l’club ni l’entraîneur ne sont réglés pour ses séances."
                                  : `L’chevalier paie cet emploi normalement — ${formatDA(listUnit)} la séance, et l’entraîneur touche sa part.`}
                              </span>
                            </span>
                          </label>
                        )}

                        {/* RÉDUCTION PAR CARTE — le prix total de la carte, fixé
                            à la main pour CE chevalier sur CET emploi. Le club et
                            l'entraîneur s'y partagent le prix au prorata, et le
                            prix d'une séance en découle. */}
                        {studentCase === "reduction" && caseRedMode === "carte" && !offered && (() => {
                          const split0 = carteReductionSplit(sub, 0);
                          const fullCarte = split0.full;
                          const current = caseRedCarteTotals[subId];
                          const effective = current != null && current > 0 ? current : fullCarte;
                          const split = carteReductionSplit(sub, effective);
                          return (
                            <div className="mt-2 rounded-lg border border-accent/40 bg-accent-wash/30 px-2.5 py-2">
                              <div className="flex flex-wrap items-end gap-2">
                                <div>
                                  <label className="mb-1 flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-accent-ink">
                                    <Ticket className="h-3 w-3" /> Prix total de la carte (DA)
                                  </label>
                                  <Input
                                    type="number"
                                    min={0}
                                    value={current ?? ""}
                                    onChange={(e) =>
                                      setCaseRedCarteTotals((prev) => ({
                                        ...prev,
                                        [subId]: Math.max(0, Number(e.target.value) || 0),
                                      }))
                                    }
                                    placeholder={String(Math.round(fullCarte))}
                                    className="w-32"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCaseRedCarteTotals((prev) => {
                                      const next = { ...prev };
                                      delete next[subId];
                                      return next;
                                    })
                                  }
                                  className="pb-2.5 text-[10px] font-bold text-muted hover:text-accent-ink hover:underline"
                                >
                                  Tarif plein ({formatDA(fullCarte)})
                                </button>
                              </div>
                              <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-center">
                                <div className="rounded-md bg-surface/70 px-1.5 py-1">
                                  <span className="block text-[8px] font-semibold uppercase tracking-wide text-muted">
                                    Séance
                                  </span>
                                  <strong className="block text-[11px] text-ink">
                                    {formatDA(split.perSeance)}
                                  </strong>
                                </div>
                                <div className="rounded-md bg-surface/70 px-1.5 py-1">
                                  <span className="block text-[8px] font-semibold uppercase tracking-wide text-muted">
                                    Part club
                                  </span>
                                  <strong className="block text-[11px] text-primary">
                                    {formatDA(split.club)}
                                  </strong>
                                </div>
                                <div className="rounded-md bg-surface/70 px-1.5 py-1">
                                  <span className="block text-[8px] font-semibold uppercase tracking-wide text-muted">
                                    Part entraîneur
                                  </span>
                                  <strong className="block text-[11px] text-accent-ink">
                                    {formatDA(split.trainer)}
                                  </strong>
                                </div>
                              </div>
                              <p className="mt-1 text-[8.5px] leading-snug text-muted">
                                Carte de <strong className="text-ink">{split.size}</strong> séances ·
                                la famille verse <strong className="text-ink">{formatDA(split.perSeance)}</strong>{" "}
                                par séance ; présences, soldes et paie en découlent.
                              </p>
                            </div>
                          );
                        })()}

                        <div className="mt-2 flex flex-wrap items-end gap-2">
                          {offered ? (
                            <span className="text-[10px] font-semibold text-success">
                              Rien à encaisser sur cet emploi du temps.
                            </span>
                          ) : (
                            <>
                              <div>
                                <label className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-muted">
                                  {isEdit ? "Solde à ajouter (DA)" : "Avance versée (DA)"}
                                </label>
                                <Input
                                  type="number"
                                  min={0}
                                  value={paid || ""}
                                  onChange={(e) =>
                                    setSolds({
                                      ...solds,
                                      [subId]: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  placeholder="0"
                                  className="w-36"
                                />
                              </div>
                              {suggestion > 0 && (
                                <button
                                  onClick={() => setSolds({ ...solds, [subId]: suggestion })}
                                  className="pb-2.5 text-[10px] font-bold text-primary hover:underline"
                                >
                                  Une carte ({formatDA(suggestion)})
                                </button>
                              )}
                              <span className="pb-2.5 text-[10px] text-muted">
                                ≈ {seances} séance(s) couverte(s)
                              </span>
                            </>
                          )}
                        </div>

                        {/* L'ENGAGEMENT DE CE CRÉNEAU — réglé ici, ou porté en dette.
                            Il est distinct de la cotisation : c'est le frais d'entrée
                            du groupe (tenue, équipement, assurance), et il ne se paie
                            qu'une fois. */}
                        {!offered && engagementBaseFeeOf(subId) > 0 && !engagementAlreadyCharged(subId) && (
                          <div
                            className={`mt-2 rounded-lg border px-2.5 py-2 ${
                              engagementWaivedOf(subId)
                                ? "border-line bg-canvas/50"
                                : engagementChecked(subId)
                                  ? "border-success/45 bg-success/10"
                                  : "border-warning/45 bg-warning/10"
                            }`}
                          >
                            {/* ACTIVER / DÉSACTIVER l'engagement à la création : un
                                geste commercial, ou un chevalier déjà équipé. */}
                            <label className="flex cursor-pointer items-center justify-between gap-2 border-b border-line/60 pb-1.5">
                              <span className="flex items-center gap-1 text-[11px] font-semibold text-ink">
                                <ShieldCheck className="h-3 w-3 text-accent-ink" />
                                Engagement de ce créneau
                              </span>
                              <span className="flex items-center gap-1.5 text-[10px] font-bold">
                                <span className={engagementWaivedOf(subId) ? "text-muted" : "text-success"}>
                                  {engagementWaivedOf(subId) ? "Désactivé" : "Actif"}
                                </span>
                                <input
                                  type="checkbox"
                                  checked={!engagementWaivedOf(subId)}
                                  onChange={() => toggleEngagementWaived(subId)}
                                  className="h-4 w-4 shrink-0"
                                />
                              </span>
                            </label>

                            {engagementWaivedOf(subId) ? (
                              <p className="mt-1.5 text-[9px] leading-relaxed text-muted">
                                Engagement <strong className="text-ink">non réclamé</strong> à ce
                                chevalier : aucun frais d&apos;entrée n&apos;est porté à sa fiche
                                pour cet emploi du temps.
                              </p>
                            ) : (
                              <>
                                {/* MONTANT de l'engagement — modifiable (réduction sur
                                    le frais d'entrée lui-même). */}
                                <div className="mt-2 flex flex-wrap items-end gap-2">
                                  <div>
                                    <label className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-muted">
                                      Montant de l&apos;engagement (DA)
                                    </label>
                                    <Input
                                      type="number"
                                      min={0}
                                      max={engagementBaseFeeOf(subId)}
                                      value={engagementTotal[subId] ?? engagementBaseFeeOf(subId)}
                                      onChange={(e) =>
                                        setEngagementTotal({
                                          ...engagementTotal,
                                          [subId]: Math.max(0, Number(e.target.value) || 0),
                                        })
                                      }
                                      className="w-32"
                                    />
                                  </div>
                                  {engagementFeeOf(subId) < engagementBaseFeeOf(subId) && (
                                    <span className="pb-2 text-[10px] text-muted">
                                      Tarif plein{" "}
                                      <span className="line-through">
                                        {formatDA(engagementBaseFeeOf(subId))}
                                      </span>
                                    </span>
                                  )}
                                  {engagementTotal[subId] != null && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEngagementTotal((prev) => {
                                          const next = { ...prev };
                                          delete next[subId];
                                          return next;
                                        })
                                      }
                                      className="pb-2 text-[10px] font-bold text-muted hover:underline"
                                    >
                                      Rétablir
                                    </button>
                                  )}
                                </div>

                                <label className="mt-2 flex cursor-pointer items-start gap-2">
                                  <input
                                    type="checkbox"
                                    checked={engagementChecked(subId)}
                                    onChange={() => toggleEngagement(subId)}
                                    className="mt-0.5 h-4 w-4 shrink-0"
                                  />
                                  <span className="min-w-0">
                                    <strong className="flex items-center gap-1 text-[11px] text-ink">
                                      Engagement payé — {formatDA(engagementFeeOf(subId))}
                                    </strong>
                                    <span className="block text-[9px] leading-relaxed text-muted">
                                      {subscriptions.find((x) => x.id === subId)?.engagementDescription ||
                                        "Le frais d'entrée de ce créneau : tenue, équipement, assurance du groupe."}
                                    </span>
                                  </span>
                                </label>
                              </>
                            )}

                            {!engagementWaivedOf(subId) && engagementChecked(subId) && (
                              <div className="mt-2 flex flex-wrap items-end gap-2">
                                <div>
                                  <label className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-muted">
                                    Versé aujourd&apos;hui (DA)
                                  </label>
                                  <Input
                                    type="number"
                                    min={0}
                                    max={engagementFeeOf(subId)}
                                    value={engagementPaid[subId] ?? engagementFeeOf(subId)}
                                    onChange={(e) =>
                                      setEngagementPaid({
                                        ...engagementPaid,
                                        [subId]: Math.max(0, Number(e.target.value) || 0),
                                      })
                                    }
                                    className="w-32"
                                  />
                                </div>
                                <div className="pb-1">
                                  <span className="block text-[9px] font-bold uppercase tracking-wider text-muted">
                                    Reste dû
                                  </span>
                                  <strong
                                    className={`block text-sm ${
                                      engagementFeeOf(subId) - engagementAmountOf(subId) > 0
                                        ? "text-danger"
                                        : "text-success"
                                    }`}
                                  >
                                    {formatDA(
                                      Math.max(0, engagementFeeOf(subId) - engagementAmountOf(subId)),
                                    )}
                                  </strong>
                                </div>
                                <button
                                  onClick={() =>
                                    setEngagementPaid({
                                      ...engagementPaid,
                                      [subId]: engagementFeeOf(subId),
                                    })
                                  }
                                  className="pb-2.5 text-[10px] font-bold text-primary hover:underline"
                                >
                                  Tout l&apos;engagement
                                </button>
                              </div>
                            )}

                            {!engagementWaivedOf(subId) && !engagementChecked(subId) && (
                              <p className="mt-1 text-[9px] font-semibold text-warning">
                                {isEdit &&
                                editing?.subscriptionIds.includes(subId) &&
                                engagementTotal[subId] == null &&
                                !initialWaived.includes(subId)
                                  ? "Rien n'est encaissé ni porté tant que vous ne cochez pas « Engagement payé » (ou ne modifiez pas son montant)."
                                  : `Non coché : les ${formatDA(engagementFeeOf(subId))} partent en dette sur sa fiche, et l'alerte le rappellera à chaque passage.`}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {engagementTotals.due > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/35 bg-accent-wash/40 px-3 py-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                        <ShieldCheck className="h-3.5 w-3.5 text-accent-ink" /> Engagements des
                        créneaux rejoints
                      </span>
                      <span className="flex flex-wrap items-center gap-2 text-[11px]">
                        <Badge tone="neutral">Total {formatDA(engagementTotals.due)}</Badge>
                        <Badge tone="success">Réglé {formatDA(engagementTotals.paid)}</Badge>
                        <Badge tone={engagementTotals.rest > 0 ? "danger" : "success"}>
                          Reste {formatDA(engagementTotals.rest)}
                        </Badge>
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between rounded-xl border border-primary/30 bg-primary-50/40 px-3 py-2">
                    <span className="text-xs font-semibold text-muted">
                      {isEdit ? "Total encaissé maintenant" : "Avance totale versée à l'inscription"}
                    </span>
                    <strong className="text-sm text-primary">{formatDA(totalSold)}</strong>
                  </div>

                  {!isEdit && totalSold > 0 && (
                    <p className="rounded-xl border border-success/40 bg-success/10 p-2.5 text-[10px] leading-relaxed text-success">
                      🧾 Après la création, l&apos;écran proposera d&apos;imprimer le{" "}
                      <strong>reçu de cette avance</strong> puis le{" "}
                      <strong>bon d&apos;inscription</strong>. L&apos;avance entre dans la caisse et
                      apparaît aussitôt dans l&apos;historique des paiements du chevalier, emploi
                      du temps et carte compris.
                    </p>
                  )}

                  <p className="text-[10px] text-muted">
                    ℹ️ Le chevalier entre sur chaque emploi du temps LÀ OÙ EN EST LE GROUPE : son
                    solde est versé sur cette carte-là, les séances déjà tenues avant lui restent vides
                    sur sa ligne et les cartes précédents ne le comptent pas.
                  </p>

                  {/* -------------------------------------------------------
                      LES FRAIS D'INSCRIPTION — réclamés SEULEMENT si l'un des
                      emplois cochés entre dans le périmètre choisi par le club
                      (tous les chevaliers, un niveau, des catégories, des emplois
                      précis). Sinon ce bloc ne s'affiche même pas.

                      La famille peut en régler tout, une partie, ou rien : ce
                      qui reste part en DETTE sur la fiche, et la création n'est
                      jamais bloquée pour autant.
                      ------------------------------------------------------- */}
                  {!isEdit && feeRequired > 0 && (
                    <div className="space-y-2 rounded-xl border border-warning/40 bg-warning/5 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-warning">
                          🎫 Frais d&apos;inscription requis
                        </span>
                        <Badge tone="warning" className="font-mono font-bold">
                          {formatDA(feeRequired)}
                        </Badge>
                      </div>
                      <p className="text-[10px] leading-relaxed text-muted">
                        {feeSubIds.length} emploi(s) du temps coché(s) entrent dans le périmètre défini
                        par le club :{" "}
                        <strong className="text-ink">
                          {feeSubIds.map((id) => subLabel(id)).join(", ")}
                        </strong>
                        .
                      </p>
                      <div className="flex flex-wrap items-end gap-2">
                        <div>
                          <label className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-muted">
                            Encaissé maintenant (DA)
                          </label>
                          <Input
                            type="number"
                            min={0}
                            max={feeRequired}
                            step="0.01"
                            value={feePaidNow || ""}
                            onChange={(e) =>
                              setFeePaidNow(
                                Math.min(
                                  positiveMoney(Number(e.target.value.replace(",", ".")) || 0),
                                  feeRequired,
                                ),
                              )
                            }
                            placeholder="0"
                            className="w-36"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setFeePaidNow(feeRequired)}
                          className="pb-2.5 text-[10px] font-bold text-primary hover:underline"
                        >
                          Tout régler ({formatDA(feeRequired)})
                        </button>
                        <button
                          type="button"
                          onClick={() => setFeePaidNow(0)}
                          className="pb-2.5 text-[10px] font-bold text-warning hover:underline"
                        >
                          Créer avec la dette
                        </button>
                      </div>
                      <p
                        className={`rounded-lg p-2 text-[10px] font-semibold ${
                          feeDebt > 0 ? "bg-danger/10 text-danger" : "bg-success/10 text-success"
                        }`}
                      >
                        {feeDebt > 0
                          ? `${formatDA(feeDebt)} resteront en DETTE sur sa fiche — visible partout tant qu'ils ne sont pas réglés.`
                          : "Frais entièrement réglés : aucune dette d'inscription sur sa fiche."}
                      </p>
                    </div>
                  )}

                  {!isEdit && feeRequired === 0 && (school?.registrationFee ?? 0) > 0 && paidSubIds.length > 0 && (
                    <p className="text-[10px] text-muted">
                      ℹ️ Aucun frais d&apos;inscription pour ce chevalier : les emplois du temps cochés
                      n&apos;entrent pas dans le périmètre défini sur la page Abonnements.
                    </p>
                  )}
                </div>
              )}
          </FicheSection>

          <FicheSection
            id="compte"
            step={4}
            icon={isEdit ? KeyRound : Users}
            title={isEdit ? "Compte du portail & badge" : "Compte & famille"}
            subtitle={
              isEdit
                ? "Connexion au portail et carte RFID."
                : "Un accès au portail pour lui, et le parent qui suivra ses séances."
            }
            tone="primary"
            done={accountDone}
          >
            <div className={isEdit ? "" : "grid gap-3 lg:grid-cols-2"}>
            {/* portal login — only an existing fiche has one */}
            {isEdit && (
              <div className="space-y-2 rounded-xl border border-line bg-canvas/40 p-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                  🔐 Compte du portail &amp; badge
                </span>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted">
                      Email de connexion
                    </label>
                    <Input value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted">
                      Nouveau mot de passe
                    </label>
                    <Input
                      value={editPassword}
                      onChange={(e) => setEditPassword(e.target.value)}
                      placeholder="Laisser vide pour ne pas changer"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted">Carte RFID</label>
                    <Input value={editRfid} onChange={(e) => setEditRfid(e.target.value)} />
                  </div>
                </div>
              </div>
            )}


            {/* ---------------------------------------------------------------
                LE COMPTE DE CONNEXION DU CHEVALIER — à la création seulement.
                Une fiche existante gère le sien dans le bloc « Compte du portail
                & badge » un peu plus haut.
                --------------------------------------------------------------- */}
            {!isEdit && (
              <div className="space-y-3 rounded-xl border border-accent/30 bg-accent-wash/30 p-3">
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={wantAccount}
                    onChange={(e) => setWantAccount(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[var(--accent)]"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-accent-ink">
                      <KeyRound className="h-3.5 w-3.5" /> Ouvrir un compte de connexion
                    </span>
                    <span className="mt-0.5 block text-[10px] leading-relaxed text-muted">
                      Le chevalier pourra se connecter à son portail et y suivre ses
                      présences, ses absences et ses paiements. Sans compte, sa fiche
                      fonctionne exactement pareil — elle n&apos;a simplement pas
                      d&apos;accès.
                    </span>
                  </span>
                </label>

                <AnimatePresence initial={false}>
                  {wantAccount && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0, transition: { duration: 0.16 } }}
                      className="overflow-hidden"
                    >
                      <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-muted">
                            Email de connexion <span className="text-danger">*</span>
                          </label>
                          <Input
                            type="email"
                            autoComplete="off"
                            value={accEmail}
                            onChange={(e) => setAccEmail(e.target.value)}
                            placeholder="chevalier@exemple.com"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-muted">
                            Mot de passe <span className="text-danger">*</span>
                          </label>
                          <Input
                            type="text"
                            autoComplete="off"
                            value={accPassword}
                            onChange={(e) => setAccPassword(e.target.value)}
                            placeholder="6 caractères au minimum"
                          />
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* ---------------------------------------------------------------
                LE PARENT — rattaché à un parent existant, ou créé ici même.
                --------------------------------------------------------------- */}
            {!isEdit && (
              <div className="space-y-3 rounded-xl border border-primary/25 bg-primary-50/40 p-3">
                <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-accent-ink">
                  <Users className="h-3.5 w-3.5" /> Parent du chevalier
                </span>

                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { value: "none", label: "Aucun" },
                      { value: "existing", label: "Parent existant" },
                      { value: "new", label: "Nouveau parent" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setParentMode(opt.value)}
                      className={`cursor-pointer rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                        parentMode === opt.value
                          ? "border-accent/45 bg-accent/15 text-accent-ink"
                          : "border-line bg-surface text-muted hover:border-accent/30 hover:text-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <AnimatePresence initial={false} mode="wait">
                  {parentMode === "existing" && (
                    <motion.div
                      key="existing"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0, transition: { duration: 0.16 } }}
                      className="overflow-hidden"
                    >
                      <div className="pt-1">
                        <label className="mb-1 block text-xs font-semibold text-muted">
                          Chercher le parent — nom ou téléphone
                        </label>
                        {selectedParent ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2">
                            <span className="min-w-0">
                              <strong className="block truncate text-sm text-ink">
                                {[selectedParent.firstName, selectedParent.lastName]
                                  .filter(Boolean)
                                  .join(" ") || "Parent"}
                              </strong>
                              <span className="block text-[10px] text-muted">
                                {[selectedParent.phone, selectedParent.phone2, selectedParent.email]
                                  .filter(Boolean)
                                  .join(" · ") || "—"}
                                {selectedParent.childIds.length > 0
                                  ? ` · ${selectedParent.childIds.length} enfant(s)`
                                  : ""}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setParentId("");
                                setParentQuery("");
                              }}
                              className="cursor-pointer rounded-lg border border-line bg-surface px-2 py-1 text-[10px] font-bold text-muted transition-colors hover:text-ink"
                            >
                              Changer
                            </button>
                          </div>
                        ) : (
                          <>
                            <SearchInput
                              value={parentQuery}
                              onChange={setParentQuery}
                              placeholder="Nom, prénom ou numéro de téléphone…"
                            />
                            {db.parents.length === 0 ? (
                              <p className="mt-1.5 text-[10px] text-muted">
                                Aucun parent enregistré — choisissez « Nouveau parent ».
                              </p>
                            ) : (
                              <div className="mt-1.5 max-h-52 overflow-y-auto rounded-xl border border-line bg-surface">
                                {parentMatches.length === 0 ? (
                                  <p className="p-3 text-center text-[10px] italic text-muted">
                                    Aucun parent ne correspond à «&nbsp;{parentQuery.trim()}&nbsp;»
                                    — choisissez « Nouveau parent ».
                                  </p>
                                ) : (
                                  parentMatches.map((par) => (
                                    <button
                                      key={par.id}
                                      type="button"
                                      onClick={() => setParentId(par.id)}
                                      className="flex w-full cursor-pointer items-center justify-between gap-2 border-b border-line/60 px-3 py-2 text-start transition-colors last:border-0 hover:bg-accent/10"
                                    >
                                      <span className="min-w-0">
                                        <strong className="block truncate text-xs text-ink">
                                          {[par.firstName, par.lastName]
                                            .filter(Boolean)
                                            .join(" ") || "Parent"}
                                        </strong>
                                        <span className="block text-[10px] text-muted">
                                          {[par.phone, par.phone2].filter(Boolean).join(" · ") ||
                                            par.email ||
                                            "—"}
                                        </span>
                                      </span>
                                      {par.childIds.length > 0 && (
                                        <Badge tone="neutral" className="shrink-0 text-[9px]">
                                          {par.childIds.length} enfant(s)
                                        </Badge>
                                      )}
                                    </button>
                                  ))
                                )}
                              </div>
                            )}
                            <p className="mt-1.5 text-[10px] text-muted">
                              {db.parents.length > 0 &&
                                `${parentMatches.length} parent(s) affiché(s) sur ${db.parents.length}.`}
                            </p>
                          </>
                        )}
                      </div>
                    </motion.div>
                  )}

                  {parentMode === "new" && (
                    <motion.div
                      key="new"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0, transition: { duration: 0.16 } }}
                      className="overflow-hidden"
                    >
                      <div className="space-y-3 pt-1">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-muted">
                              Prénom du parent
                            </label>
                            <Input
                              value={pFirstName}
                              onChange={(e) => setPFirstName(e.target.value)}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-muted">
                              Nom du parent
                            </label>
                            <Input
                              value={pLastName}
                              onChange={(e) => setPLastName(e.target.value)}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-muted">
                              Téléphone
                            </label>
                            <Input
                              type="tel"
                              value={pPhone}
                              onChange={(e) => setPPhone(e.target.value)}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-muted">
                              Email
                            </label>
                            <Input
                              type="email"
                              value={pEmail}
                              onChange={(e) => setPEmail(e.target.value)}
                            />
                          </div>
                        </div>

                        <label className="flex cursor-pointer items-start gap-2.5 border-t border-line pt-3">
                          <input
                            type="checkbox"
                            checked={pWantAccount}
                            onChange={(e) => setPWantAccount(e.target.checked)}
                            className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[var(--accent)]"
                          />
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-accent-ink">
                              <KeyRound className="h-3.5 w-3.5" /> Ouvrir un compte au parent
                            </span>
                            <span className="mt-0.5 block text-[10px] leading-relaxed text-muted">
                              Il suivra depuis son portail les présences, les absences et
                              les paiements de chacun de ses chevaliers.
                            </span>
                          </span>
                        </label>

                        <AnimatePresence initial={false}>
                          {pWantAccount && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: "auto" }}
                              exit={{ opacity: 0, height: 0, transition: { duration: 0.16 } }}
                              className="overflow-hidden"
                            >
                              <div className="pt-1">
                                <label className="mb-1 block text-xs font-semibold text-muted">
                                  Mot de passe du parent <span className="text-danger">*</span>
                                </label>
                                <Input
                                  type="text"
                                  autoComplete="off"
                                  value={pPassword}
                                  onChange={(e) => setPPassword(e.target.value)}
                                  placeholder="6 caractères au minimum"
                                />
                                <p className="mt-1 text-[10px] text-muted">
                                  Il se connectera avec l&apos;email saisi ci-dessus.
                                </p>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            </div>
          </FicheSection>

          {!isEdit && (
            <FicheSection
              id="recap"
              step={5}
              icon={ClipboardCheck}
              title="Récapitulatif"
              subtitle="Ce qui sera écrit en cliquant sur « Créer le chevalier »."
              tone="accent"
              done={identityDone && subIds.length > 0}
            >
              <div className="grid gap-2 sm:grid-cols-3">
                <RecapTile label="Emplois du temps" value={String(subIds.length)} tone="primary" />
                <RecapTile label="Avance versée" value={formatDA(totalSold)} tone="success" />
                <RecapTile
                  label="Frais d'inscription dus"
                  value={formatDA(feeDebt)}
                  tone={feeDebt > 0 ? "danger" : "success"}
                />
              </div>
              {subIds.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line p-3 text-center text-[11px] text-muted">
                  Aucun emploi du temps coché — le chevalier sera créé sans groupe.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {subIds.map((subId) => {
                    const p = placementOf(subId);
                    const past = pastPlacement(subId);
                    const n = past ? placementBacklogCount(db, subId, p, arrivalDay) : 0;
                    const point = joinPointOf(subId);
                    return (
                      <li
                        key={subId}
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                          past ? "border-warning/40 bg-warning/10" : "border-success/30 bg-success/5"
                        }`}
                      >
                        <strong className="min-w-0 text-ink">{subLabel(subId)}</strong>
                        <span className="flex flex-wrap items-center gap-1.5">
                          {past && p ? (
                            <>
                              <Badge tone="warning" className="text-[10px]">
                                {carteShort(p.carteCode)} · séance {p.seance + 1} · {formatDateFr(p.date)}
                              </Badge>
                              <Badge tone="warning" className="text-[10px]">
                                {n} à régulariser
                              </Badge>
                            </>
                          ) : (
                            <Badge tone="success" className="text-[10px]">
                              {carteShort(point.monthCode)} · séance {point.slotIndex + 1} · départ normal
                            </Badge>
                          )}
                          {(solds[subId] || 0) > 0 && !freeOn(subId) && (
                            <Badge tone="primary" className="text-[10px]">
                              {formatDA(solds[subId] || 0)}
                            </Badge>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {backlogTotal > 0 && (
                <p className="flex items-start gap-2 rounded-xl border border-warning/45 bg-warning/10 p-3 text-[11px] leading-relaxed text-ink">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                  <span>
                    <strong>{backlogTotal} séance(s) passée(s)</strong> lui seront rattachées sans
                    rien débiter. Vous devrez régler ses présences et absences depuis le{" "}
                    <strong>tableau de bord</strong> ou l&apos;écran <strong>Présences</strong>.
                  </span>
                </p>
              )}
            </FicheSection>
          )}
        </div>
      </Modal>
    </>
  );
}
