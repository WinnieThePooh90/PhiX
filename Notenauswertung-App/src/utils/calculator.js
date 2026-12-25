/**
 * Grade Calculator Utility
 * Implements typical German grading logic based on points/errors
 */

import { ABI_BAWUE_2026_120_BE_BANDS } from '../data/kmBwAbiPhysik2026GradingKey';
import { getFormulaKeyIntercept, gradeFromFormulaPoints, buildFormulaBands } from '../data/formulaGradingKey';
import { gradeFromVorlage1Points, isVorlage1KeyFamilyId, buildVorlage1Bands } from '../data/vorlage1GradingKey';
import { parseCustomGradingKeys } from './customGradingKeys';
import {
  getBuiltinNpPercentAnchors,
  notenpunkteFromNpAnchors,
  deriveNpAnchorsFromClassicBands,
  buildNpBandsFromLinearAnchors,
} from '../data/npGradingKeyAnchors';

const EXAM_SCORE_META_KEYS = new Set([
  '_counted',
  '_nachschreiber',
  '_nachschreiberFields',
  '_nachschreiberFieldMaxPoints',
  '_manualGrade',
  '_manualGradeValue',
  '_memberOverrides',
]);

/** Obergrenze für Aufgabenfelder (global + Nachschreiber-Erweiterung) */
export const EXAM_ABS_MAX_FIELDS = 100;

const isExamFieldIndexKey = (k) => /^\d+$/.test(String(k));

/** Deutsche und englische Dezimalschreibweise (z. B. „0,5“ oder „3.5“). */
export const parseLocalizedDecimal = (raw, fallback = NaN) => {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : fallback;
  const n = parseFloat(String(raw).trim().replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
};

/** Punktefeld: leer oder ungültig → 0. */
export const parseScorePointsValue = (raw) => {
  const n = parseLocalizedDecimal(raw, NaN);
  return Number.isFinite(n) ? n : 0;
};

/**
 * @param {unknown} scoreData
 * @param {number|null|undefined} maxFieldCount — nur Felder 0 .. maxFieldCount-1 in die Summe (Nachschreiber); weglassen = alle numerischen Feldschlüssel wie bisher
 */
export const getNormalizedExamScore = (scoreData, maxFieldCount = null) => {
  if (scoreData === undefined || scoreData === null || scoreData === '') return { fields: {}, counted: true, total: 0, value: '' };
  if (typeof scoreData === 'object') {
    const counted = scoreData._counted !== false;
    let fields = { ...scoreData };
    const hasNumericKey = Object.keys(scoreData).some(isExamFieldIndexKey);
    if (!hasNumericKey && scoreData.value !== undefined && scoreData.value !== null && scoreData.value !== '') {
      fields[0] = scoreData.value;
    }
    const hasAnyValidField = Object.entries(fields).some(([k, v]) => isExamFieldIndexKey(k) && v !== '' && v !== null && v !== undefined);
    const total = Object.entries(fields)
      .filter(([k]) => !EXAM_SCORE_META_KEYS.has(k))
      .filter(([k]) => isExamFieldIndexKey(k))
      .filter(([k]) => {
        if (maxFieldCount == null || maxFieldCount === undefined) return true;
        return parseInt(k, 10) < maxFieldCount;
      })
      .reduce((sum, [_, v]) => sum + parseScorePointsValue(v), 0);
    return { fields, counted, total, value: hasAnyValidField ? total : '' };
  }
  return { fields: { 0: scoreData }, counted: true, total: parseScorePointsValue(scoreData), value: scoreData };
};

/** Anzahl Aufgabenfelder für die Berechnung (Nachschreiber kann über exam.numFields hinausgehen) */
export const getStudentEffectiveExamFieldCount = (exam, studentId) => {
  const baseN = Math.max(1, Math.min(EXAM_ABS_MAX_FIELDS, exam?.numFields || 1));
  const sc = exam?.scores?.[studentId] ?? exam?.errors?.[studentId];
  if (sc && typeof sc === 'object' && sc._nachschreiber) {
    const n = parseInt(sc._nachschreiberFields, 10);
    if (!Number.isNaN(n)) return Math.max(1, Math.min(EXAM_ABS_MAX_FIELDS, n));
    return baseN;
  }
  return baseN;
};

/** Tabellenbreite: genug Spalten für jeden Schüler (inkl. Nachschreiber mit mehr Feldern) */
export const getExamDisplayFieldCount = (exam, studentsList) => {
  let m = Math.max(1, Math.min(EXAM_ABS_MAX_FIELDS, exam?.numFields || 1));
  (studentsList || []).forEach((s) => {
    m = Math.max(m, getStudentEffectiveExamFieldCount(exam, s.id));
  });
  return Math.min(EXAM_ABS_MAX_FIELDS, m);
};

/** Maximalpunkte-Map eines Nachschreibers (`_nachschreiberFieldMaxPoints`). */
export const getNachschreiberFieldMaxPoints = (scoreData) => {
  const raw = scoreData?._nachschreiberFieldMaxPoints;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw;
};

/** Max-Regel für eine Aufgabenspalte aus einer Punkte-Map (Klausur oder Nachschreiber). */
export const getExamFieldMaxRuleFromMap = (fieldMaxMap, fieldIndex) => {
  const fmp = fieldMaxMap;
  if (!fmp || typeof fmp !== 'object') {
    return { configured: false, max: null };
  }
  const keyStr = String(fieldIndex);
  const has =
    Object.prototype.hasOwnProperty.call(fmp, fieldIndex) ||
    Object.prototype.hasOwnProperty.call(fmp, keyStr);
  if (!has) {
    return { configured: false, max: null };
  }
  const raw = fmp[fieldIndex] ?? fmp[keyStr];
  if (raw === '' || raw === undefined || raw === null) {
    return { configured: false, max: null };
  }
  const maxN = parseFloat(String(raw).replace(',', '.'));
  if (Number.isNaN(maxN)) {
    return { configured: false, max: null };
  }
  return { configured: true, max: maxN };
};

export const getExamTaskMaxRule = (exam, fieldIndex) =>
  getExamFieldMaxRuleFromMap(exam?.fieldMaxPoints, fieldIndex);

export const getExamTaskMaxRuleForStudent = (exam, studentId, fieldIndex) => {
  const sc = exam?.scores?.[studentId];
  if (sc && typeof sc === 'object' && sc._nachschreiber) {
    const fmp = getNachschreiberFieldMaxPoints(sc);
    const keyStr = String(fieldIndex);
    const hasNach =
      Object.prototype.hasOwnProperty.call(fmp, fieldIndex) ||
      Object.prototype.hasOwnProperty.call(fmp, keyStr);
    if (hasNach) {
      return getExamFieldMaxRuleFromMap(fmp, fieldIndex);
    }
  }
  return getExamTaskMaxRule(exam, fieldIndex);
};

export const buildInitialNachschreiberFieldMaxPoints = (exam, fieldCount) => {
  const out = {};
  const n = Math.max(1, Math.min(EXAM_ABS_MAX_FIELDS, fieldCount || 1));
  const fmp = exam?.fieldMaxPoints;
  for (let i = 0; i < n; i += 1) {
    const v = fmp?.[i] ?? fmp?.[String(i)];
    out[i] = v !== undefined && v !== null ? v : '';
  }
  return out;
};

/** Eingabe rot: kleiner 0; ohne Task-Max nur 0; mit Task-Max über eingetragenem Maximum. */
export const isExamScoreFieldOutOfRange = (rawValue, rule) => {
  if (rawValue === '' || rawValue === undefined || rawValue === null) return false;
  const n = typeof rawValue === 'number' ? rawValue : parseFloat(String(rawValue).replace(',', '.'));
  if (Number.isNaN(n)) return false;
  if (n < 0) return true;
  if (!rule.configured) return n !== 0;
  return n > rule.max;
};

/** Projekt-Themenfelder: 0 … EXAM_ABS_MAX_FIELDS (im Gegensatz zu Klausuren mindestens 1). */
export const getProjectNumFields = (project) =>
  Math.max(0, Math.min(EXAM_ABS_MAX_FIELDS, Number(project?.numFields) || 0));

export const isProjectGroupGradeMode = (project) => project?.gradeScope === 'group';

export const getProjectGroups = (project) => {
  const g = project?.groups;
  if (!g || typeof g !== 'object' || Array.isArray(g)) return {};
  return g;
};

export const normalizeProjectScoresMap = (scores) => {
  if (scores == null) return {};
  if (typeof scores === 'string') {
    try {
      const parsed = JSON.parse(scores);
      return typeof parsed === 'object' && parsed && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof scores === 'object' && !Array.isArray(scores) ? scores : {};
};

export const getProjectGroupScoreData = (project, groupId) => {
  const scores = normalizeProjectScoresMap(project?.scores);
  const key = String(groupId);
  const raw = scores[groupId] ?? scores[key];
  return raw !== undefined && raw !== null ? raw : null;
};

export const normalizeProjectMemberOverrides = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) out[String(k)] = { ...v };
  }
  return out;
};

export const getStudentProjectGroupId = (project, studentId) => {
  if (!isProjectGroupGradeMode(project)) return null;
  const sid = Number(studentId);
  for (const [gid, grp] of Object.entries(getProjectGroups(project))) {
    const ids = Array.isArray(grp?.studentIds) ? grp.studentIds : [];
    if (ids.some((id) => Number(id) === sid)) return gid;
  }
  return null;
};

/** Pro-Mitglied-Einstellungen in project.scores[groupId]._memberOverrides[studentId]. */
export const getProjectGroupMemberOverride = (rawGroupScore, memberId) => {
  if (!rawGroupScore || typeof rawGroupScore !== 'object') return null;
  const mo = normalizeProjectMemberOverrides(rawGroupScore._memberOverrides);
  const key = String(memberId);
  const o = mo[memberId] ?? mo[key];
  return o && typeof o === 'object' ? o : null;
};

export const isProjectGroupMemberManualGradeActive = (rawGroupScore, memberId) =>
  isExamManualGradeActive(getProjectGroupMemberOverride(rawGroupScore, memberId));

export const getProjectMemberManualGradeStoredValue = (rawGroupScore, memberId) => {
  const memberVal = getExamManualGradeStoredValue(getProjectGroupMemberOverride(rawGroupScore, memberId));
  if (memberVal.trim() !== '') return memberVal;
  return getExamManualGradeStoredValue(rawGroupScore);
};

export const isProjectGroupMemberCounted = (project, groupId, memberId) => {
  const raw = getProjectGroupScoreData(project, groupId);
  const memberOv = getProjectGroupMemberOverride(raw, memberId);
  if (memberOv && Object.prototype.hasOwnProperty.call(memberOv, '_counted')) {
    return memberOv._counted !== false;
  }
  if (raw && typeof raw === 'object' && raw._counted === false) return false;
  const effN = getStudentEffectiveProjectFieldCount(project, memberId);
  const { counted } = getNormalizedExamScore(raw, effN);
  return counted;
};

export const isProjectScoreCountedForStudent = (project, studentId) => {
  if (!project?.active) return false;
  const scoreKey = getProjectScoreKeyForStudent(project, studentId);
  if (scoreKey == null) return false;
  if (isProjectGroupGradeMode(project)) {
    return isProjectGroupMemberCounted(project, scoreKey, studentId);
  }
  const raw = project.scores?.[scoreKey];
  if (raw && typeof raw === 'object' && raw._counted === false) return false;
  const { counted } = getNormalizedExamScore(raw, getStudentEffectiveProjectFieldCount(project, studentId));
  return counted;
};

/** Schlüssel in project.scores: bei Gruppennoten die Gruppen-ID, sonst die Schüler-ID. */
export const getProjectScoreKeyForStudent = (project, studentId) => {
  if (isProjectGroupGradeMode(project)) {
    return getStudentProjectGroupId(project, studentId);
  }
  return studentId;
};

export const getStudentEffectiveProjectFieldCount = (project, _studentId) =>
  getProjectNumFields(project);

export const getProjectEffectiveFieldCountForScoreKey = (project, _scoreKey) =>
  getProjectNumFields(project);

export const getProjectDisplayFieldCount = (project, studentsList) => {
  let m = getProjectNumFields(project);
  if (isProjectGroupGradeMode(project)) {
    Object.keys(getProjectGroups(project)).forEach((gid) => {
      m = Math.max(m, getProjectEffectiveFieldCountForScoreKey(project, gid));
    });
  } else {
    (studentsList || []).forEach((s) => {
      m = Math.max(m, getStudentEffectiveProjectFieldCount(project, s.id));
    });
  }
  return Math.min(EXAM_ABS_MAX_FIELDS, m);
};

const getProjectMaxPointsForFieldCount = (project, n) => {
  const baseN = getProjectNumFields(project);
  let sum = 0;
  for (let i = 0; i < n; i += 1) {
    sum += parseScorePointsValue(project.fieldMaxPoints?.[i]);
  }
  if (sum <= 0) {
    if (n <= baseN) return parseScorePointsValue(project.maxPoints);
    return 0;
  }
  return sum;
};

export const getStudentProjectMaxPointsForGrade = (project, studentId) => {
  const n = getStudentEffectiveProjectFieldCount(project, studentId);
  return getProjectMaxPointsForFieldCount(project, n);
};

export const getProjectMaxPointsForScoreKey = (project, scoreKey) => {
  const n = getProjectEffectiveFieldCountForScoreKey(project, scoreKey);
  return getProjectMaxPointsForFieldCount(project, n);
};

/** Summe der Maximalpunkte nur für die für diesen Schüler gültigen Aufgabenfelder */
export const getStudentExamMaxPointsForGrade = (exam, studentId) => {
  const n = getStudentEffectiveExamFieldCount(exam, studentId);
  const sc = exam.scores?.[studentId];
  const baseN = Math.max(1, Math.min(EXAM_ABS_MAX_FIELDS, exam.numFields || 1));
  let sum = 0;
  if (sc && typeof sc === 'object' && sc._nachschreiber) {
    const fmp = getNachschreiberFieldMaxPoints(sc);
    for (let i = 0; i < n; i += 1) {
      const keyStr = String(i);
      const hasNach =
        Object.prototype.hasOwnProperty.call(fmp, i) ||
        Object.prototype.hasOwnProperty.call(fmp, keyStr);
      if (hasNach) {
        sum += parseScorePointsValue(fmp[i] ?? fmp[keyStr]);
      } else {
        sum += parseScorePointsValue(exam.fieldMaxPoints?.[i]);
      }
    }
    if (sum <= 0) {
      if (n <= baseN) return parseScorePointsValue(exam.maxPoints);
      return 0;
    }
    return sum;
  }
  for (let i = 0; i < n; i += 1) {
    sum += parseScorePointsValue(exam.fieldMaxPoints?.[i]);
  }
  if (sum <= 0) {
    if (n <= baseN) return parseScorePointsValue(exam.maxPoints);
    return 0;
  }
  return sum;
};

export const isExamManualGradeActive = (scoreData) =>
  Boolean(scoreData && typeof scoreData === 'object' && scoreData._manualGrade === true);

export const getExamManualGradeStoredValue = (scoreData) => {
  if (!scoreData || typeof scoreData !== 'object') return '';
  const v = scoreData._manualGradeValue;
  if (v === undefined || v === null) return '';
  return String(v);
};

/** Manuell gespeicherte Klausurnote → klassische Skala 1–6 (für Mittelwerte / Anzeige). */
export const parseExamManualGradeToClassic = (raw, gradeSystem = 'classic') =>
  storedGradeStringToClassic(raw, gradeSystem);

/**
 * Klausurnote eines Schülers: manuell (wenn aktiv) oder aus Punkten / Schlüssel berechnet.
 */
export const getExamGradeForStudent = (exam, studentId, customGradingKeys = null, gradeSystem = 'classic') => {
  const rawScoreData = exam.scores?.[studentId];
  const effN = getStudentEffectiveExamFieldCount(exam, studentId);
  const { counted, total } = getNormalizedExamScore(rawScoreData, effN);
  if (!counted) return null;

  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (isExamManualGradeActive(rawScoreData)) {
    if (isPointsBasedGradeSystem(gs)) {
      const np = storedGradeStringToNotenpunkte(getExamManualGradeStoredValue(rawScoreData), gs);
      return np !== null ? np : null;
    }
    return parseExamManualGradeToClassic(getExamManualGradeStoredValue(rawScoreData));
  }

  const maxPts = getStudentExamMaxPointsForGrade(exam, studentId);
  const customDef = getCustomKeyDefinition(customGradingKeys, exam.keyType || '1');
  const keyType = exam.keyType || '1';

  if (isPointsBasedGradeSystem(gs)) {
    const np = notenpunkteFromGradingKeyPoints(total, maxPts, keyType, null, customDef);
    return np !== null ? np : null;
  }

  const calculatedGrade = calculateGradeFromThresholds(total, maxPts, keyType, null, customDef);
  return Number.isFinite(calculatedGrade) ? calculatedGrade : null;
};

/** Klassenschnitt einer Klausur (nur zählende Schüler mit gültiger Note). */
export const computeExamClassAverage = (exam, students, customGradingKeys = null, gradeSystem = 'classic') => {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  let sum = 0;
  let count = 0;
  for (const s of students ?? []) {
    const rawSc = exam?.scores?.[s.id];
    const effN = getStudentEffectiveExamFieldCount(exam, s.id);
    const { counted } = getNormalizedExamScore(rawSc, effN);
    if (!counted) continue;
    const customDef = getCustomKeyDefinition(customGradingKeys, exam.keyType || '1');
    if (isPointsBasedGradeSystem(gs)) {
      let np = null;
      if (isExamManualGradeActive(rawSc)) {
        np = storedGradeStringToNotenpunkte(getExamManualGradeStoredValue(rawSc), gs);
      } else {
        const { total } = getNormalizedExamScore(rawSc, effN);
        const maxPts = getStudentExamMaxPointsForGrade(exam, s.id);
        np = notenpunkteFromGradingKeyPoints(total, maxPts, exam.keyType || '1', null, customDef);
      }
      if (np === null) continue;
      sum += np;
    } else {
      const grade = getExamGradeForStudent(exam, s.id, customGradingKeys, gs);
      if (grade === null || !Number.isFinite(grade)) continue;
      sum += grade;
    }
    count += 1;
  }
  if (count === 0) return null;
  const avg = sum / count;
  if (isPointsBasedGradeSystem(gs)) return avg;
  return Math.round(avg * 100) / 100;
};

/** Klassenschnitt eines Tests (nur zählende Schüler mit gültiger Note). */
export const computeTestClassAverage = (test, students, customGradingKeys = null, gradeSystem = 'classic') => {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  let sum = 0;
  let count = 0;
  const scoreMap = test?.scores ?? test?.errors;
  for (const s of students ?? []) {
    const raw = scoreMap?.[s.id];
    const { counted } = getNormalizedTestScore(raw);
    if (!counted) continue;
    const grade = getTestGradeForStudent(test, s.id, customGradingKeys, gs);
    if (grade === null || !Number.isFinite(grade)) continue;
    sum += grade;
    count += 1;
  }
  if (count === 0) return null;
  const avg = sum / count;
  if (isPointsBasedGradeSystem(gs)) return avg;
  return Math.round(avg * 100) / 100;
};

/** Anzeige des Klassenschnitts unter NOTE (Klausur/Test). */
export const formatExamClassAverageDisplay = (average, gradeSystem = 'classic') => {
  if (average === null || average === undefined) return '';
  const gradeSys = normalizeCourseGradeSystem(gradeSystem);
  const n = Number(average);
  if (!Number.isFinite(n)) return '';
  if (isPointsBasedGradeSystem(gradeSys)) {
    return n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }
  return n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export const getNormalizedOralGrade = (gradeData) => {
  if (gradeData === undefined || gradeData === null || gradeData === '') return { value: '', counted: true };
  if (typeof gradeData === 'object') {
    return { value: gradeData.value ?? '', counted: gradeData._counted !== false };
  }
  return { value: gradeData, counted: true };
};

const parseOralWeekPt = (raw) => {
  const n = parseInt(String(raw), 10);
  if (Number.isNaN(n)) return 0;
  return n;
};

/**
 * Normalisierte Wochenpunkte als Array der Länge `weekCount` (mit 0 aufgefüllt).
 * Unterstützt `weekPoints: number[]` sowie ältere Einträge mit nur `week1`.
 */
export const getNormalizedOralWeekPointsArray = (gradeData, weekCount) => {
  const n = Math.max(0, Number(weekCount) || 0);
  let arr = [];
  if (gradeData && typeof gradeData === 'object') {
    if (Array.isArray(gradeData.weekPoints) && gradeData.weekPoints.length > 0) {
      arr = gradeData.weekPoints.map((v) => parseOralWeekPt(v));
    } else if (gradeData.week1 !== undefined && gradeData.week1 !== null && gradeData.week1 !== '') {
      arr = [parseOralWeekPt(gradeData.week1)];
    }
  }
  while (arr.length < n) arr.push(0);
  if (arr.length > n) arr = arr.slice(0, n);
  return arr;
};

/** Summe aller Wochenpunkte (innerhalb `weekCount`) */
export const getOralTotalWeekPoints = (gradeData, weekCount) =>
  getNormalizedOralWeekPointsArray(gradeData, weekCount).reduce((a, b) => a + b, 0);

/**
 * Normalisierte Wochennoten als gespeicherte Wert-Strings (leer = keine Note).
 * @returns {string[]}
 */
export const getNormalizedOralWeekGradesArray = (gradeData, weekCount) => {
  const n = Math.max(0, Number(weekCount) || 0);
  let arr = [];
  if (gradeData && typeof gradeData === 'object' && Array.isArray(gradeData.weekGrades)) {
    arr = gradeData.weekGrades.map((v) => (v == null ? '' : String(v)));
  }
  while (arr.length < n) arr.push('');
  if (arr.length > n) arr = arr.slice(0, n);
  return arr;
};

/**
 * Berechnet im Modus „Erweitert: Noten“ den Mittelwert der eingetragenen Wochennoten.
 * @returns {number | null} Klassische Note oder Notenpunkte (je nach gradeSystem)
 */
export function computeOralExtendedGradesAverage(gradeData, weekCount, gradeSystem, counted = true) {
  if (!counted) return null;
  const gs = normalizeCourseGradeSystem(gradeSystem);
  const weekGrades = getNormalizedOralWeekGradesArray(gradeData, weekCount);
  const values = [];
  for (const raw of weekGrades) {
    const t = String(raw ?? '').trim();
    if (!t) continue;
    if (isPointsBasedGradeSystem(gs)) {
      const np = storedGradeStringToNotenpunkte(t, gs);
      if (np !== null) values.push(np);
    } else {
      const classic = storedGradeStringToClassic(t, gs);
      if (classic !== null && Number.isFinite(classic)) values.push(classic);
    }
  }
  if (!values.length) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  const avg = sum / values.length;
  if (gs === 'points') return Math.round(avg);
  if (gs === 'points_half') return Math.round(avg * 2) / 2;
  return avg;
}

/** Anzeige einer gespeicherten Wochennote (Modus „Erweitert: Noten“). */
export function formatStoredOralWeekGradeDisplay(raw, gradeSystem = 'classic') {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  const t = String(raw ?? '').trim();
  if (!t) return '';
  if (isPointsBasedGradeSystem(gs)) {
    const np = storedGradeStringToNotenpunkte(t, gs);
    if (np === null) return '';
    return isHalfPointsGradeSystem(gs) ? np.toFixed(1) : String(np);
  }
  const classic = storedGradeStringToClassic(t, gs);
  return classic !== null ? formatGrade(classic, gs) : '';
}

/** `formatGrade`-Opts für „Berechnet“ im erweiterten Mündlich-Modus. */
export function oralExtendedCalculatedFormatOpts(
  gradeSystem,
  { useAbiNotenpunkte = false, extendedGradesMode = false, extendedPointsMode = false } = {},
) {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (useAbiNotenpunkte || (isPointsBasedGradeSystem(gs) && (extendedGradesMode || extendedPointsMode))) {
    return { inputScale: 'notenpunkte' };
  }
  return undefined;
}

const ORAL_WEEK_DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Anzeigename einer Wochenspalte (ISO-Datum wird formatiert, sonst gespeicherter Text). */
export function getOralWeekColumnLabel(weekDates, weekIndex) {
  const raw = (weekDates || [])[weekIndex];
  if (raw == null || raw === '') return `Woche ${weekIndex + 1}`;
  const s = String(raw);
  if (ORAL_WEEK_DATE_ISO.test(s)) {
    return new Date(`${s}T00:00:00`).toLocaleDateString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
    });
  }
  return s;
}

/** Standard-Bezeichnung beim Anlegen einer neuen Wochenspalte */
export function defaultOralWeekColumnLabel(date = new Date()) {
  return date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

/** Anzeige eines Wochenpunkts (ganze Zahl, positives Vorzeichen mit +) */
export function formatOralWeekPointDisplay(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  return v > 0 ? `+${v}` : String(v);
}

/** Faktor BY aus «Beste Note α» (Vorlage PA, Zelle BY1 bei Notenpunkte „Nein“) */
const ORAL_BY_FROM_ALPHA = {
  1: 1,
  1.25: 1.11,
  1.5: 1.235,
  1.75: 1.385,
  2: 1.56,
};

export const ORAL_BEST_NOTE_ALPHA_OPTIONS = [1, 1.25, 1.5, 1.75, 2];

export const normalizeOralBestNoteAlpha = (raw) => {
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(',', '.'));
  if (Number.isNaN(n)) return ORAL_BEST_NOTE_ALPHA_OPTIONS[0];
  let closest = ORAL_BEST_NOTE_ALPHA_OPTIONS[0];
  let bestD = Math.abs(n - closest);
  for (const v of ORAL_BEST_NOTE_ALPHA_OPTIONS) {
    const d = Math.abs(n - v);
    if (d < bestD) {
      bestD = d;
      closest = v;
    }
  }
  return closest;
};

export const oralBestNoteAlphaToByFactor = (alpha) => ORAL_BY_FROM_ALPHA[normalizeOralBestNoteAlpha(alpha)] ?? 1;

/** Streuung β: 0 … 1, Schritt 0,1 (wie Vorlage C2) */
export const normalizeOralSpreadBeta = (raw) => {
  let n = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(',', '.'));
  if (Number.isNaN(n)) return 0.5;
  n = Math.min(1, Math.max(0, n));
  return Math.round(n * 10) / 10;
};

/** Schlechteste Note: 4,00 … 6,00 in 0,25-Schritten */
export const ORAL_WORST_NOTE_OPTIONS = Array.from({ length: 9 }, (_, i) => 4 + i * 0.25);

export const normalizeOralWorstNote = (raw) => {
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(',', '.'));
  if (Number.isNaN(n)) return 6;
  const q = Math.round(n * 4) / 4;
  return Math.min(6, Math.max(4, q));
};

/** Punktesystem (erweiterte mündliche): beste Ausgangslage = hohe Notenpunkte (11 … 15). */
export const ORAL_POINTS_BEST_OPTIONS = [11, 12, 13, 14, 15];

/** Punktesystem: schlechteste Ausgangslage = niedrige Notenpunkte (0 … 5). */
export const ORAL_POINTS_WORST_OPTIONS = [0, 1, 2, 3, 4, 5];

/**
 * Gespeicherten Wert → beste NP (11–15). Legacy: klassische „Beste Note“ α (1 … 2) → 15.
 */
export const normalizeOralBestNotePoints = (raw) => {
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(',', '.'));
  if (!Number.isFinite(n)) return 15;
  const ri = Math.round(n);
  if (ri >= 11 && ri <= 15) return ri;
  if (n >= 1 && n <= 2.25) return 15;
  return Math.min(15, Math.max(11, ri));
};

/**
 * Gespeicherten Wert → schlechteste NP (0–5). Legacy: klassische Note 4–6 → 0 (Minimum der NP-Skala).
 */
export const normalizeOralWorstNotePoints = (raw) => {
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(',', '.'));
  if (!Number.isFinite(n)) return 0;
  const ri = Math.round(n);
  if (ri >= 0 && ri <= 5) return ri;
  if (n >= 4 && n <= 6) return 0;
  return Math.min(5, Math.max(0, ri));
};

/**
 * Punkte → Note (1,00 … 6,00 in ¼-Schritten).
 *
 * 1. Normierung q in [0, 1]: `q = (punkte - punkteMin) / (punkteMax - punkteMin)` — 0 = schlecht, 1 = gut;
 *    Werte außerhalb werden auf [0, 1] gekappt.
 * 2. Umkehr für die Notenskala: `t = 1 - q` — hohe Punkte → kleines t (gute Note).
 * 3. Note: `besteNote + (schlechtesteNote - besteNote) * t ** (1 + streuung)` — zwischen bester und
 *    schlechtester Note; Exponent 1 + streuung: streuung 0 → gleichmäßig in t, streuung 1 → stärkere
 *    Krümmung (Kompression in der Mitte der t-Skala, ausgeprägtere Ränder).
 * 4. Runden: `Math.round(note * 4) / 4`, dann auf den Bereich 1 … 6 begrenzen.
 */
export function berechneNote(punkte, punkteMin, punkteMax, besteNote, schlechtesteNote, streuung) {
  const p = Number(punkte);
  const pMin = Number(punkteMin);
  const pMax = Number(punkteMax);
  const bN = Number(besteNote);
  const sN = Number(schlechtesteNote);
  const str = Number(streuung);
  if (![p, pMin, pMax, bN, sN, str].every(Number.isFinite)) return null;
  const denom = pMax - pMin;
  if (denom <= 0) return null;
  let q = (p - pMin) / denom;
  if (q < 0) q = 0;
  if (q > 1) q = 1;
  const t = 1 - q;
  const exp = 1 + str;
  const powT = t <= 0 ? 0 : t ** exp;
  const note = bN + (sN - bN) * powT;
  const rounded = Math.round(note * 4) / 4;
  return Math.min(6, Math.max(1, rounded));
}

/**
 * Wochenpunktsummen → Notenpunkte 0 … 15 (ganz), gleiche Normierung wie {@link berechneNote},
 * aber auf der NP-Skala: hohe Summe → hohe NP (beste Einstellung), niedrige Summe → niedrige NP.
 */
export function berechneNotenpunkte(punkte, punkteMin, punkteMax, bestNp, worstNp, streuung) {
  const p = Number(punkte);
  const pMin = Number(punkteMin);
  const pMax = Number(punkteMax);
  let bNp = Number(bestNp);
  let wNp = Number(worstNp);
  const str = Number(streuung);
  if (![p, pMin, pMax, bNp, wNp, str].every(Number.isFinite)) return null;
  if (wNp > bNp) [wNp, bNp] = [bNp, wNp];
  const denom = pMax - pMin;
  if (denom <= 0) return null;
  let q = (p - pMin) / denom;
  if (q < 0) q = 0;
  if (q > 1) q = 1;
  const t = 1 - q;
  const exp = 1 + str;
  const powT = t <= 0 ? 0 : t ** exp;
  const np = bNp + (wNp - bNp) * powT;
  const rounded = Math.round(np);
  return Math.min(15, Math.max(0, rounded));
}

/**
 * Endnote exakt (Vorlage PA «Mündlich», Spalte G):
 * I = Summe Wochenpunkte, F = max(I) über die Klasse, BY = Faktor(α), H = max(0, I/(F·BY)),
 * bei Notenpunkte „Nein“: G = D·(6 − 5·H^β), sonst (Abitur-Notenpunkte): G = D·(15·H^β),
 * D = 1, wenn Wochenbereich gewertet wird (hier: erweiterter Modus aktiv).
 */
export const computeOralEndnoteExakt = ({
  studentSumWeekPoints,
  maxSumWeekPointsInClass,
  bestNoteAlpha,
  spreadBeta,
  counted,
  /** Entspricht Excel I1 ≠ „Nein“ (Abitur-Notenpunkte) */
  useAbiNotenpunkte = false,
}) => {
  if (!counted) return null;
  const D = 1;
  const beta = normalizeOralSpreadBeta(spreadBeta);
  const by = oralBestNoteAlphaToByFactor(bestNoteAlpha);
  const fMax = Math.max(1, Number(maxSumWeekPointsInClass) || 0);
  const I = Number(studentSumWeekPoints) || 0;
  let H = I / (fMax * by);
  if (H < 0) H = 0;
  if (H > 1) H = 1;
  /* Excel: POWER(H,0)=1; 0^β mit β>0 → 0 */
  const pow = beta === 0 ? 1 : Math.pow(H, beta);
  let G;
  if (useAbiNotenpunkte) {
    G = D * (15 * pow);
  } else {
    G = D * (6 - 5 * pow);
  }
  if (!Number.isFinite(G)) return null;
  if (useAbiNotenpunkte) {
    return Math.min(15, Math.max(0, G));
  }
  return Math.min(6, Math.max(1, G));
};

/**
 * Erweiterte mündliche Berechnung: bei Abitur-Notenpunkten weiter Vorlage PA (H aus Klassenspitze),
 * bei **Punktesystem** ohne ABI: {@link berechneNotenpunkte} mit einstellbarer Spanne (beste NP 11–15,
 * schlechteste NP 0–5); sonst klassisch {@link berechneNote} mit Min/Max der Klasse.
 */
export const computeOralExtendedCalculatedGrade = ({
  studentSumWeekPoints,
  weekCount: _weekCount,
  maxSumWeekPointsInClass,
  /** Minimum der Summen-Wochenpunkte über alle Schüler dieser Liste */
  classMinWeekSum,
  /** Maximum der Summen-Wochenpunkte über alle Schüler dieser Liste */
  classMaxWeekSum,
  bestNoteAlpha,
  weekSpread,
  worstNote,
  counted,
  useAbiNotenpunkte = false,
  gradeSystem = 'classic',
}) => {
  if (!counted) return null;
  if (useAbiNotenpunkte) {
    return computeOralEndnoteExakt({
      studentSumWeekPoints,
      maxSumWeekPointsInClass,
      bestNoteAlpha,
      spreadBeta: weekSpread,
      counted: true,
      useAbiNotenpunkte: true,
    });
  }
  const pMin = Number(classMinWeekSum);
  const pMax = Number(classMaxWeekSum);
  if (!Number.isFinite(pMin) || !Number.isFinite(pMax)) return null;
  const spread = normalizeOralSpreadBeta(weekSpread);
  const gs = normalizeCourseGradeSystem(gradeSystem);

  if (isPointsBasedGradeSystem(gs)) {
    let bestNp = normalizeOralBestNotePoints(bestNoteAlpha);
    let worstNp = normalizeOralWorstNotePoints(worstNote);
    if (worstNp > bestNp) [worstNp, bestNp] = [bestNp, worstNp];
    if (pMax === pMin) {
      const mid = Math.round((bestNp + worstNp) / 2);
      return Math.min(15, Math.max(0, mid));
    }
    return berechneNotenpunkte(studentSumWeekPoints, pMin, pMax, bestNp, worstNp, spread);
  }

  const b = normalizeOralBestNoteAlpha(bestNoteAlpha);
  const s = normalizeOralWorstNote(worstNote);
  if (pMax === pMin) {
    const mid = (b + s) / 2;
    return Math.min(6, Math.max(1, Math.round(mid * 4) / 4));
  }
  return berechneNote(studentSumWeekPoints, pMin, pMax, b, s, spread);
};

/** Mündliche Note auf ¼-Schritte runden (1,0 … 6,0) */
export const roundOralNoteToQuarter = (grade) => {
  const g = typeof grade === 'number' ? grade : parseFloat(String(grade).replace(',', '.'));
  if (Number.isNaN(g)) return null;
  const q = Math.round(g * 4) / 4;
  return Math.min(6, Math.max(1, q));
};

/** @param {unknown} scoreData — Zahl/Text oder `{ value, _counted?, _nachschreiber?, _nachschreiberMaxPoints? }` oder Aufgabenfeld-Objekt */
export const getNormalizedTestScore = (scoreData, maxFieldCount = null) => {
  if (scoreData === undefined || scoreData === null || scoreData === '') return { value: '', counted: true, fields: {}, total: 0 };
  return getNormalizedExamScore(scoreData, maxFieldCount);
};

// Notenschlüssel Parameter: Schlüssel 1–3 = Formel; 4–6 = frühere lineare Schlüssel 1–3
export const getThresholds = (type) => {
  switch (type) {
    case '4': return { percent1: 95, percent2: 75, percent4: 45 };
    case '5': return { percent1: 95, percent2: 77, percent4: 47 };
    case '6': return { percent1: 95, percent2: 80, percent4: 50 };
    case 'abi':
      return { percent1: 95, percent2: 75, percent4: 45 };
    default: return { percent1: 95, percent2: 75, percent4: 45 };
  }
};

/**
 * Benutzerdefinierte Schwellen (wie Schlüssel 1–3) mit optionalen Plateaus (wie 4–6).
 * @param {{ percent1: unknown, percent2: unknown, percent4: unknown, goodPlateauMin?: unknown, badPlateauMax?: unknown }} raw
 * @returns {{ percent1: number, percent2: number, percent4: number, goodPlateauMin?: number, badPlateauMax?: number } | null}
 */
export const normalizeGradeKeyThresholds = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  const p1 = parseFloat(String(raw.percent1).replace(',', '.'));
  const p2 = parseFloat(String(raw.percent2).replace(',', '.'));
  const p4 = parseFloat(String(raw.percent4).replace(',', '.'));
  if (![p1, p2, p4].every((x) => Number.isFinite(x))) return null;

  let percent1 = Math.min(100, Math.max(0.01, p1));
  let percent4 = Math.min(percent1 - 0.02, Math.max(0, p4));
  let percent2 = Math.max(percent4 + 0.01, Math.min(percent1 - 0.01, p2));

  const out = { percent1, percent2, percent4 };

  if (raw.goodPlateauMin !== undefined && raw.goodPlateauMin !== null && raw.goodPlateauMin !== '') {
    const gp = parseFloat(String(raw.goodPlateauMin).replace(',', '.'));
    if (Number.isFinite(gp)) out.goodPlateauMin = Math.min(100, Math.max(0, gp));
  }
  if (raw.badPlateauMax !== undefined && raw.badPlateauMax !== null && raw.badPlateauMax !== '') {
    const bp = parseFloat(String(raw.badPlateauMax).replace(',', '.'));
    if (Number.isFinite(bp)) out.badPlateauMax = Math.min(100, Math.max(0, bp));
  }
  return out;
};

export const resolveGradingThresholds = (type, overrideThresholds) => {
  const normalized =
    overrideThresholds != null && typeof overrideThresholds === 'object'
      ? normalizeGradeKeyThresholds(overrideThresholds)
      : null;
  return normalized ?? getThresholds(type);
};

export const CUSTOM_KEY_PREFIX = 'custom:';

/** @param {unknown} customGradingKeys */
export const getCustomKeyDefinition = (customGradingKeys, keyType) => {
  if (!keyType || typeof keyType !== 'string' || !keyType.startsWith(CUSTOM_KEY_PREFIX)) return null;
  const id = keyType.slice(CUSTOM_KEY_PREFIX.length);
  const list = parseCustomGradingKeys(customGradingKeys);
  return list.find((k) => String(k?.id) === id) ?? null;
};

/**
 * Note aus Prozent-Bändern (jeweils inkl. lo und hi, 0–100).
 * @param {number} percent
 * @param {{ g: number, lo: number, hi: number }[]} bands
 */
export const gradeFromPercentBands = (percent, bands) => {
  const p = Number(percent);
  if (!Number.isFinite(p)) return null;
  if (!bands?.length) return null;
  const sorted = [...bands].sort((a, b) => Number(b.lo) - Number(a.lo));
  for (let i = 0; i < sorted.length; i += 1) {
    const b = sorted[i];
    const lo = Number(b.lo);
    const hi = Number(b.hi);
    const g = Number(b.g);
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || !Number.isFinite(g)) continue;
    if (p >= lo - 1e-9 && p <= hi + 1e-9) return g;
  }
  for (let i = 0; i < sorted.length; i += 1) {
    const b = sorted[i];
    const lo = Number(b.lo);
    const g = Number(b.g);
    if (!Number.isFinite(lo) || !Number.isFinite(g)) continue;
    if (p >= lo - 1e-9) return g;
  }
  return 6.0;
};

/** Notenpunkte aus Prozent-Bändern (nutzt `band.np`, falls gesetzt — z. B. ABI-Schlüssel). */
export const notenpunkteFromPercentBands = (percent, bands) => {
  const p = Number(percent);
  if (!Number.isFinite(p) || !bands?.length) return null;
  const sorted = [...bands].sort((a, b) => Number(b.lo) - Number(a.lo));
  for (let i = 0; i < sorted.length; i += 1) {
    const b = sorted[i];
    const lo = Number(b.lo);
    const hi = Number(b.hi);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) continue;
    if (p >= lo - 1e-9 && p <= hi + 1e-9) {
      if (b.np != null && Number.isFinite(Number(b.np))) return Math.round(Number(b.np));
      const g = Number(b.g);
      if (Number.isFinite(g)) return classicGradeToGradingKeyNotenpunkte(g);
      return null;
    }
  }
  for (let i = 0; i < sorted.length; i += 1) {
    const b = sorted[i];
    const lo = Number(b.lo);
    if (!Number.isFinite(lo)) continue;
    if (p >= lo - 1e-9) {
      if (b.np != null && Number.isFinite(Number(b.np))) return Math.round(Number(b.np));
      const g = Number(b.g);
      if (Number.isFinite(g)) return classicGradeToGradingKeyNotenpunkte(g);
      return null;
    }
  }
  return null;
};

/** Punkte aus Prozent der Maximalpunktzahl, gerundet auf halbe Punkte (Anzeige eigener Schlüssel). */
export const pointsFromPercentHalfStep = (maxPoints, percent) => {
  const max = Number(maxPoints);
  const pct = Number(percent);
  if (!Number.isFinite(max) || max <= 0 || !Number.isFinite(pct)) return 0;
  return Math.round(((max * pct) / 100) * 2) / 2;
};

export const normalizeQuarterGrade = (g) => Math.round(Number(g) * 4) / 4;

/**
 * Lückenlose Punktintervalle in 0,5er-Schritten: jede Punktzahl k·0,5 (0 … max) gehört genau einer Note.
 * Grenzen zwischen benachbarten Noten sind eindeutig (kein doppeltes 45,5 als Max und Min).
 * Entspricht `gradeFromPercentBands((pts/max)*100, bands)` auf dem Raster halber Punkte.
 */
export const displayPointIntervalsHalfSteps = (maxPoints, bands) => {
  const max = Number(maxPoints);
  if (!Number.isFinite(max) || max <= 0 || !bands?.length) return [];
  const steps = Math.max(0, Math.round(max * 2));
  const runs = [];
  let curG = null;
  let runStart = null;
  for (let hi = 0; hi <= steps; hi += 1) {
    const pts = hi / 2;
    const pct = (pts / max) * 100;
    const gRaw = gradeFromPercentBands(pct, bands);
    const gKey = normalizeQuarterGrade(gRaw);
    if (curG === null) {
      curG = gKey;
      runStart = pts;
    } else if (gKey !== curG) {
      runs.push({ g: curG, pktLo: runStart, pktHi: (hi - 1) / 2 });
      curG = gKey;
      runStart = pts;
    }
  }
  if (curG !== null) runs.push({ g: curG, pktLo: runStart, pktHi: steps / 2 });
  const merged = [];
  for (const r of runs) {
    if (merged.length && merged[merged.length - 1].g === r.g) {
      merged[merged.length - 1].pktHi = r.pktHi;
    } else {
      merged.push({ ...r });
    }
  }
  return merged.sort((a, b) => a.g - b.g);
};

/**
 * Lückenlose Punktintervalle in 0,5er-Schritten für Notenpunkte (0–15):
 * Gruppiert nach `np` statt nach klassischer Note `g`, damit 14 NP und 15 NP
 * (die beide auf 1,0 abgebildet werden) getrennte Punktbereiche erhalten.
 * Entspricht `notenpunkteFromPercentBands((pts/max)*100, bands)` auf dem Raster halber Punkte.
 */
export const displayPointIntervalsHalfStepsNp = (maxPoints, bands) => {
  const max = Number(maxPoints);
  if (!Number.isFinite(max) || max <= 0 || !bands?.length) return [];
  const steps = Math.max(0, Math.round(max * 2));
  const runs = [];
  let curNp = null;
  let runStart = null;
  for (let hi = 0; hi <= steps; hi += 1) {
    const pts = hi / 2;
    const pct = (pts / max) * 100;
    const npRaw = notenpunkteFromPercentBands(pct, bands);
    if (npRaw === null || !Number.isFinite(Number(npRaw))) continue;
    const npKey = Math.round(Number(npRaw));
    if (curNp === null) {
      curNp = npKey;
      runStart = pts;
    } else if (npKey !== curNp) {
      runs.push({ np: curNp, pktLo: runStart, pktHi: (hi - 1) / 2 });
      curNp = npKey;
      runStart = pts;
    }
  }
  if (curNp !== null) runs.push({ np: curNp, pktLo: runStart, pktHi: steps / 2 });
  const merged = [];
  for (const r of runs) {
    if (merged.length && merged[merged.length - 1].np === r.np) {
      merged[merged.length - 1].pktHi = r.pktHi;
    } else {
      merged.push({ ...r });
    }
  }
  return merged.sort((a, b) => b.np - a.np);
};

/**
 * Erzeugt Prozent-Bänder aus Anker-Schwellen (Sampling), gleiche Stufenlogik wie Schlüssel 1–6.
 * @param {object} overrideThresholds Rohdaten für normalizeGradeKeyThresholds
 * @param {number} refMaxPoints Referenz-Maximalpunkte für die Simulation
 */
export const buildBandsFromAnchorThresholds = (overrideThresholds, refMaxPoints = 50, samples = 8000) => {
  const norm = normalizeGradeKeyThresholds(overrideThresholds);
  if (!norm) return null;
  const ref = Math.max(1, Number(refMaxPoints) || 50);
  const steps = Math.max(200, Math.floor(samples));
  let prevG = null;
  let startPct = 0;
  const out = [];
  for (let i = 0; i <= steps; i += 1) {
    const pct = (i / steps) * 100;
    const pts = (pct / 100) * ref;
    const g = calculateGradeFromThresholds(pts, ref, '1', norm, null);
    const gq = Math.round(Number(g) * 4) / 4;
    if (prevG === null) {
      prevG = gq;
      startPct = 0;
    } else if (gq !== prevG) {
      const boundary = ((i - 0.5) / steps) * 100;
      out.push({ g: prevG, lo: startPct, hi: boundary });
      prevG = gq;
      startPct = boundary;
    }
  }
  out.push({ g: prevG, lo: startPct, hi: 100 });
  return out;
};

/** Kernlogik Schlüssel 1–3 und Mittelbereich 4–6 (ohne Plateau-Ränder). */
function gradeFromThreeAnchors(percent, percent1, percent2, percent4) {
  if (percent >= percent1) return 1.0;

  if (percent >= percent2) {
    const stepSize = (percent1 - percent2) / 4;
    if (percent >= percent1 - stepSize * 1) return 1.25;
    if (percent >= percent1 - stepSize * 2) return 1.5;
    if (percent >= percent1 - stepSize * 3) return 1.75;
    return 2.0;
  }

  if (percent >= percent4) {
    const stepSize = (percent2 - percent4) / 8;
    if (percent >= percent2 - stepSize * 1) return 2.25;
    if (percent >= percent2 - stepSize * 2) return 2.5;
    if (percent >= percent2 - stepSize * 3) return 2.75;
    if (percent >= percent2 - stepSize * 4) return 3.0;
    if (percent >= percent2 - stepSize * 5) return 3.25;
    if (percent >= percent2 - stepSize * 6) return 3.5;
    if (percent >= percent2 - stepSize * 7) return 3.75;
    return 4.0;
  }

  const stepSize = percent4 / 8;
  if (percent >= percent4 - stepSize * 1) return 4.25;
  if (percent >= percent4 - stepSize * 2) return 4.5;
  if (percent >= percent4 - stepSize * 3) return 4.75;
  if (percent >= percent4 - stepSize * 4) return 5.0;
  if (percent >= percent4 - stepSize * 5) return 5.25;
  if (percent >= percent4 - stepSize * 6) return 5.5;
  if (percent >= percent4 - stepSize * 7) return 5.75;

  return 6.0;
}

// Berechnet die Note anhand von 3 Stufen: 1.0, 2.0, und 4.0
// Z.b. Key 1: 1.0=95%, 2.0=75%, 4.0=45%
// optional customKey: { bands: [{ g, lo, hi }] } — überschreibt type/override für die Umrechnung
export const calculateGradeFromThresholds = (points, maxPoints, type, overrideThresholds = null, customKey = null) => {
  if (points === null || points === undefined || points === '') return null;
  const p = parseLocalizedDecimal(points, NaN);
  const max = parseLocalizedDecimal(maxPoints, NaN);
  // Kein gültiger Maßstab: bei gültiger Punktzahl (z. B. 0) Note 6 — sonst keine Note.
  if (max <= 0) {
    return Number.isFinite(p) ? 6.0 : null;
  }
  const percent = (p / max) * 100;

  if (customKey && isVorlage1KeyFamilyId(customKey.id)) {
    return gradeFromVorlage1Points(p, max);
  }

  const formulaIntercept = getFormulaKeyIntercept(type);
  if (formulaIntercept != null && !customKey?.bands?.length) {
    return gradeFromFormulaPoints(p, max, formulaIntercept);
  }

  if (typeof type === 'string' && type.startsWith(CUSTOM_KEY_PREFIX) && (!customKey || !customKey.bands?.length)) {
    return calculateGradeFromThresholds(points, maxPoints, '1', null, null);
  }

  if (customKey?.bands?.length) {
    return gradeFromPercentBands(percent, customKey.bands);
  }
  
  if (type === 'abi') {
    return gradeFromPercentBands(percent, ABI_BAWUE_2026_120_BE_BANDS);
  }

  const th = resolveGradingThresholds(type, overrideThresholds);
  if (th.badPlateauMax != null && percent <= th.badPlateauMax) return 6.0;
  if (th.goodPlateauMin != null && percent >= th.goodPlateauMin) return 1.0;

  return gradeFromThreeAnchors(percent, th.percent1, th.percent2, th.percent4);
};

/**
 * Effektive Maximalpunktzahl für einen Schüler-Testeintrag (global oder bei Nachschreiber `_nachschreiberMaxPoints` bzw. `_nachschreiberFieldMaxPoints`).
 * @param {object} test
 * @param {unknown} scoreData
 * @param {string|number|null} [studentId]
 */
export const getEffectiveTestMaxPoints = (test, scoreData, studentId = null) => {
  if (studentId !== null && studentId !== undefined) {
    return getStudentExamMaxPointsForGrade(test, studentId);
  }
  if (typeof scoreData === 'object' && scoreData !== null) {
    const nachFieldMax = getNachschreiberFieldMaxPoints(scoreData);
    if (Object.keys(nachFieldMax).length > 0) {
      const n = parseInt(scoreData._nachschreiberFields, 10) || Math.max(1, Math.min(EXAM_ABS_MAX_FIELDS, test?.numFields || 1));
      let sum = 0;
      for (let i = 0; i < n; i += 1) {
        const keyStr = String(i);
        if (Object.prototype.hasOwnProperty.call(nachFieldMax, i) || Object.prototype.hasOwnProperty.call(nachFieldMax, keyStr)) {
          sum += parseScorePointsValue(nachFieldMax[i] ?? nachFieldMax[keyStr]);
        } else {
          sum += parseScorePointsValue(test?.fieldMaxPoints?.[i]);
        }
      }
      if (sum > 0) return sum;
    }
    if (scoreData._nachschreiber === true) {
      const o = parseFloat(String(scoreData._nachschreiberMaxPoints).replace(',', '.'));
      if (Number.isFinite(o) && o > 0) return o;
    }
  }
  const maxRaw = parseFloat(test?.maxPoints);
  return Number.isFinite(maxRaw) && maxRaw > 0 ? maxRaw : 10;
};

/**
 * Note aus erreichten Punkten und effektivem Maximum (global oder Nachschreiber-Maximum pro Schüler).
 * @param {object} test
 * @param {unknown} pointsRaw
 * @param {unknown} customGradingKeys
 * @param {unknown} [scoreData] — Rohdaten aus `scores[studentId]` für Nachschreiber-Maximum
 */
export const calculateTestGradeForStudentEntry = (
  test,
  pointsRaw,
  customGradingKeys,
  scoreData = undefined,
  gradeSystem = 'classic',
) => {
  if (pointsRaw === null || pointsRaw === undefined || pointsRaw === '') return null;
  const rawKt = String(test?.keyType ?? '1');
  const kt = rawKt === '10' ? '1' : rawKt || '1';
  const max = getEffectiveTestMaxPoints(test, scoreData);
  const p = parseFloat(String(pointsRaw).replace(',', '.'));
  if (!Number.isFinite(p)) return null;
  const pts = Math.min(max, Math.max(0, p));
  const customDef = getCustomKeyDefinition(customGradingKeys, kt);
  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (isPointsBasedGradeSystem(gs)) {
    return notenpunkteFromGradingKeyPoints(pts, max, kt, null, customDef);
  }
  const calculated = calculateGradeFromThresholds(pts, max, kt, null, customDef);
  return Number.isFinite(calculated) ? calculated : null;
};

/** Testnote eines Schülers: manuell (wenn aktiv) oder aus Punkten / Schlüssel berechnet. */
export const getTestGradeForStudent = (test, studentId, customGradingKeys = null, gradeSystem = 'classic') => {
  const scoreMap = test.scores ?? test.errors;
  const raw = scoreMap?.[studentId];
  const effN = getStudentEffectiveExamFieldCount(test, studentId);
  const { fields, counted, total, value } = getNormalizedExamScore(raw, effN);
  if (!counted) return null;

  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (isExamManualGradeActive(raw)) {
    if (isPointsBasedGradeSystem(gs)) {
      const np = storedGradeStringToNotenpunkte(getExamManualGradeStoredValue(raw), gs);
      return np !== null ? np : null;
    }
    return parseExamManualGradeToClassic(getExamManualGradeStoredValue(raw), gradeSystem);
  }

  const hasAnyEntry = typeof raw === 'object' && raw !== null
    ? Object.entries(raw).some(([k, v]) => isExamFieldIndexKey(k) && v !== '' && v !== null && v !== undefined) || (raw.value !== undefined && raw.value !== '')
    : raw !== '' && raw !== null && raw !== undefined;

  if (!hasAnyEntry && test?.active === false) return null;

  const maxPts = getStudentExamMaxPointsForGrade(test, studentId) || (parseFloat(test?.maxPoints) > 0 ? parseFloat(test?.maxPoints) : 10);
  const rawKt = String(test?.keyType ?? '1');
  const kt = rawKt === '10' ? '1' : rawKt || '1';
  const customDef = getCustomKeyDefinition(customGradingKeys, kt);

  const pts = Math.min(maxPts, Math.max(0, total));

  if (isPointsBasedGradeSystem(gs)) {
    return notenpunkteFromGradingKeyPoints(pts, maxPts, kt, null, customDef);
  }
  const calculated = calculateGradeFromThresholds(pts, maxPts, kt, null, customDef);
  return Number.isFinite(calculated) ? calculated : null;
};

/** GFS-Notentext wie mündlich (z. B. 1,25); Komma als Dezimaltrenner erlaubt. */
export const parseGfsNoteValue = (raw) => {
  if (raw === undefined || raw === null || raw === '') return null;
  const g = parseFloat(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(g)) return null;
  return g;
};

/**
 * GFS-Einträge für den schriftlichen Teil: nur wenn „gehalten“ und gültige Note; Halbjahr-Filter wie bei Klausuren.
 * @param {Array<{ studentId: number, gehalten?: boolean, halbjahr?: string, note?: string }>} gfsEntries
 */
const getGfsGradeStatsForStudent = (studentId, entries, halbjahrFilter, gradeSystem = 'classic') => {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  let sum = 0;
  let count = 0;
  (entries || []).forEach((entry) => {
    if (entry.studentId !== studentId) return;
    if (entry.gehalten !== true) return;
    if (halbjahrFilter && entry.halbjahr !== halbjahrFilter) return;
    const g = storedGradeStringToClassic(entry.note, gs);
    if (g === null) return;
    sum += g;
    count += 1;
  });
  if (count === 0) return { gfsAvg: null, gfsSum: 0, gfsCount: 0 };
  return { gfsAvg: sum / count, gfsSum: sum, gfsCount: count };
};

function getHeldReferatNpAverage(studentId, entries, halbjahrFilter) {
  let sum = 0;
  let count = 0;
  (entries || []).forEach((entry) => {
    if (entry.studentId !== studentId) return;
    if (entry.gehalten !== true) return;
    if (halbjahrFilter && entry.halbjahr !== halbjahrFilter) return;
    const np = storedGradeStringToNotenpunkte(entry.note, 'points');
    if (np === null) return;
    sum += np;
    count += 1;
  });
  if (count === 0) return null;
  return sum / count;
}

function applyReferatFinalPercentContribution(
  studentId,
  entries,
  halbjahrFilter,
  gs,
  referatFinalPercent,
  totalPercentWeight,
  percentClassicAcc,
  percentNpAcc,
) {
  const pct = Number(referatFinalPercent);
  if (!Number.isFinite(pct) || pct <= 0) {
    return { totalPercentWeight, percentClassicAcc, percentNpAcc };
  }
  const stats = getGfsGradeStatsForStudent(studentId, entries, halbjahrFilter, gs);
  if (stats.gfsCount === 0) {
    return { totalPercentWeight, percentClassicAcc, percentNpAcc };
  }
  let nextTotal = totalPercentWeight + pct;
  let nextClassic = percentClassicAcc;
  let nextNp = percentNpAcc;
  if (isPointsBasedGradeSystem(gs)) {
    const npAvg = getHeldReferatNpAverage(studentId, entries, halbjahrFilter);
    if (npAvg !== null) nextNp += npAvg * (pct / 100);
  } else {
    nextClassic += stats.gfsAvg * (pct / 100);
  }
  return {
    totalPercentWeight: nextTotal,
    percentClassicAcc: nextClassic,
    percentNpAcc: nextNp,
  };
}

function addHeldEntriesToWrittenNpAggregate(studentId, entries, halbjahrFilter, npSum, npCount, unitWeight = 1, gs = 'points') {
  let sum = npSum;
  let count = npCount;
  const w = Number.isFinite(unitWeight) && unitWeight > 0 ? unitWeight : 1;
  (entries || []).forEach((entry) => {
    if (entry.studentId !== studentId) return;
    if (entry.gehalten !== true) return;
    if (halbjahrFilter && entry.halbjahr !== halbjahrFilter) return;
    const np = storedGradeStringToNotenpunkte(entry.note, gs);
    if (np === null) return;
    sum += np * w;
    count += w;
  });
  return { sum, count };
}

function addHeldEntriesToClassicAggregate(studentId, entries, halbjahrFilter, gs, sum, count, unitWeight = 1) {
  let aggSum = sum;
  let aggCount = count;
  const w = Number.isFinite(unitWeight) && unitWeight > 0 ? unitWeight : 1;
  (entries || []).forEach((entry) => {
    if (entry.studentId !== studentId) return;
    if (entry.gehalten !== true) return;
    if (halbjahrFilter && entry.halbjahr !== halbjahrFilter) return;
    const g = storedGradeStringToClassic(entry.note, gs);
    if (g === null) return;
    aggSum += g * w;
    aggCount += w;
  });
  return { sum: aggSum, count: aggCount };
}

function appendHeldLeistungGradeItems(items, entries, studentId, halbjahrFilter, gs, prefix, defaultShort, unitWeight = 1) {
  const isNp = isPointsBasedGradeSystem(gs);
  const w = Number.isFinite(unitWeight) && unitWeight > 0 ? unitWeight : 1;
  const pct = w < 1 ? Math.round(w * 1000) / 10 : null;
  const suffix = pct !== null && pct < 100
    ? ` (${Number.isInteger(pct) ? String(pct) : pct.toFixed(1)} %)`
    : '';
  (entries || []).forEach((entry) => {
    if (entry.studentId !== studentId) return;
    if (halbjahrFilter && entry.halbjahr !== halbjahrFilter) return;
    if (entry.gehalten !== true) return;
    const label = [entry.thema, entry.art].filter(Boolean).join(' · ') || defaultShort;
    if (isNp) {
      const np = storedGradeStringToNotenpunkte(entry.note, gs);
      if (np === null) return;
      items.push({ label: `${prefix} ${label}${suffix}`, grade: np, np, weight: w });
    } else {
      const grade = storedGradeStringToClassic(entry.note, gs);
      if (grade === null) return;
      items.push({ label: `${prefix} ${label}${suffix}`, grade, weight: w });
    }
  });
}

export const isProjectManualGradeMode = (project) => project?.gradeMode === 'manual';

/** Projekt-Note: bei gradeMode manual nur handschriftlich, sonst über Notenschlüssel (0 Themenfelder möglich). */
export const getProjectGradeForStudent = (project, studentId, customGradingKeys = null, gradeSystem = 'classic') => {
  const scoreKey = getProjectScoreKeyForStudent(project, studentId);
  if (isProjectGroupGradeMode(project) && !scoreKey) return null;
  const rawScoreData = isProjectGroupGradeMode(project)
    ? getProjectGroupScoreData(project, scoreKey)
    : normalizeProjectScoresMap(project?.scores)[studentId] ?? project?.scores?.[studentId];
  const memberOv = isProjectGroupGradeMode(project)
    ? getProjectGroupMemberOverride(rawScoreData, studentId)
    : null;
  const effN = getStudentEffectiveProjectFieldCount(project, studentId);

  if (isProjectGroupGradeMode(project)) {
    if (!isProjectGroupMemberCounted(project, scoreKey, studentId)) return null;
  } else {
    const { counted } = getNormalizedExamScore(rawScoreData, effN);
    if (!counted) return null;
  }

  const { total } = getNormalizedExamScore(rawScoreData, effN);
  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (isProjectManualGradeMode(project)) {
    const stored = isProjectGroupGradeMode(project)
      ? getProjectMemberManualGradeStoredValue(rawScoreData, studentId)
      : getExamManualGradeStoredValue(rawScoreData);
    if (isPointsBasedGradeSystem(gs)) {
      const np = storedGradeStringToNotenpunkte(stored, gs);
      return np !== null ? np : null;
    }
    return parseExamManualGradeToClassic(stored, gs);
  }

  const manualActive = isProjectGroupGradeMode(project)
    ? isProjectGroupMemberManualGradeActive(rawScoreData, studentId)
    : isExamManualGradeActive(rawScoreData);
  if (manualActive) {
    if (isPointsBasedGradeSystem(gs)) {
      const np = storedGradeStringToNotenpunkte(getExamManualGradeStoredValue(memberOv ?? rawScoreData), gs);
      return np !== null ? np : null;
    }
    return parseExamManualGradeToClassic(getExamManualGradeStoredValue(memberOv ?? rawScoreData), gs);
  }

  const maxPts = getStudentProjectMaxPointsForGrade(project, studentId);
  const customDef = getCustomKeyDefinition(customGradingKeys, project.keyType || '1');
  if (isPointsBasedGradeSystem(gs)) {
    return notenpunkteFromGradingKeyPoints(total, maxPts, project.keyType || '1', null, customDef);
  }
  const calculatedGrade = calculateGradeFromThresholds(total, maxPts, project.keyType || '1', null, customDef);
  return Number.isFinite(calculatedGrade) ? calculatedGrade : null;
};

/** Projekt-Note für einen direkten Score-Schlüssel (Schüler- oder Gruppen-ID in project.scores). */
export const getProjectGradeForScoreKey = (project, scoreKey, customGradingKeys = null, gradeSystem = 'classic') => {
  const rawScoreData = project.scores?.[scoreKey];
  const effN = getProjectEffectiveFieldCountForScoreKey(project, scoreKey);
  const { counted, total } = getNormalizedExamScore(rawScoreData, effN);
  if (!counted) return null;

  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (isProjectManualGradeMode(project)) {
    if (isPointsBasedGradeSystem(gs)) {
      const np = storedGradeStringToNotenpunkte(getExamManualGradeStoredValue(rawScoreData), gs);
      return np !== null ? np : null;
    }
    return parseExamManualGradeToClassic(getExamManualGradeStoredValue(rawScoreData), gs);
  }

  if (isExamManualGradeActive(rawScoreData)) {
    if (isPointsBasedGradeSystem(gs)) {
      const np = storedGradeStringToNotenpunkte(getExamManualGradeStoredValue(rawScoreData), gs);
      return np !== null ? np : null;
    }
    return parseExamManualGradeToClassic(getExamManualGradeStoredValue(rawScoreData), gs);
  }

  const maxPts = (() => {
    const baseN = getProjectNumFields(project);
    let sum = 0;
    for (let i = 0; i < effN; i += 1) {
      sum += parseScorePointsValue(project.fieldMaxPoints?.[i]);
    }
    if (sum <= 0) {
      if (effN <= baseN) return parseScorePointsValue(project.maxPoints);
      return 0;
    }
    return sum;
  })();
  const customDef = getCustomKeyDefinition(customGradingKeys, project.keyType || '1');
  if (isPointsBasedGradeSystem(gs)) {
    return notenpunkteFromGradingKeyPoints(total, maxPts, project.keyType || '1', null, customDef);
  }
  const calculatedGrade = calculateGradeFromThresholds(total, maxPts, project.keyType || '1', null, customDef);
  return Number.isFinite(calculatedGrade) ? calculatedGrade : null;
};

/** Bei weightingMode written/oral: Anteil an einer Klausur bzw. mündlichen Note (100 = volle Note). */
export function getProjectPillarWeightPercent(project) {
  if (!project || (project.weightingMode !== 'written' && project.weightingMode !== 'oral')) return null;
  const pct = Number(project.weightPercent);
  if (!Number.isFinite(pct) || pct <= 0) return 100;
  return Math.min(100, Math.max(0, pct));
}

function getProjectPillarUnitWeight(project) {
  if (project.weightingMode !== 'written' && project.weightingMode !== 'oral') return 1;
  return getProjectPillarWeightPercent(project) / 100;
}

function formatProjectPillarWeightSuffix(project) {
  const pct = getProjectPillarWeightPercent(project);
  if (pct === null || pct >= 100) return '';
  const rounded = Math.round(pct * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return ` (${text} %)`;
}

/** Klausur-ähnliche Bewertung (Klausur, Projekt) für Teilmittelwerte. */
const getExamLikeGradeContribution = (item, studentId, halbjahrFilter, customGradingKeys, gradeSystem = 'classic') => {
  if (!item?.active) return null;
  if (halbjahrFilter && item.halbjahr !== halbjahrFilter) return null;

  const gs = normalizeCourseGradeSystem(gradeSystem);
  const failGrade = isPointsBasedGradeSystem(gs) ? 0 : 6.0;
  const isProject = item?.projectNumber !== undefined;
  const scoreKey = isProject && isProjectGroupGradeMode(item)
    ? getStudentProjectGroupId(item, studentId)
    : studentId;
  if (isProject && isProjectGroupGradeMode(item) && !scoreKey) return null;

  const rawScoreData = item.scores?.[scoreKey];
  if (isProject && isProjectGroupGradeMode(item)) {
    if (!isProjectGroupMemberCounted(item, scoreKey, studentId)) return null;
  } else if (rawScoreData && typeof rawScoreData === 'object' && rawScoreData._counted === false) {
    return null;
  }

  const effN = isProject
    ? getStudentEffectiveProjectFieldCount(item, studentId)
    : getStudentEffectiveExamFieldCount(item, studentId);
  const { counted } = getNormalizedExamScore(rawScoreData, effN);
  if (!counted) return null;

  if (isProject) {
    const g = getProjectGradeForStudent(item, studentId, customGradingKeys, gs);
    if (isProjectManualGradeMode(item)) return g;
    return Number.isFinite(g) ? g : failGrade;
  }

  const gManual = getExamGradeForStudent(item, studentId, customGradingKeys, gs);
  return Number.isFinite(gManual) ? gManual : failGrade;
};

const NP_FAIL = 0;

/** Klausur-ähnlicher NP-Beitrag (Klausur, Projekt) — Mittelwerte im Punktesystem ohne Viertelnoten-Umweg. */
const getExamLikeNpContribution = (item, studentId, halbjahrFilter, customGradingKeys, gradeSystem = 'classic') => {
  if (!item?.active) return null;
  if (halbjahrFilter && item.halbjahr !== halbjahrFilter) return null;

  const gs = normalizeCourseGradeSystem(gradeSystem);
  const isProject = item?.projectNumber !== undefined;
  const scoreKey = isProject && isProjectGroupGradeMode(item)
    ? getStudentProjectGroupId(item, studentId)
    : studentId;
  if (isProject && isProjectGroupGradeMode(item) && !scoreKey) return null;

  const rawScoreData = item.scores?.[scoreKey];
  if (isProject && isProjectGroupGradeMode(item)) {
    if (!isProjectGroupMemberCounted(item, scoreKey, studentId)) return null;
  } else if (rawScoreData && typeof rawScoreData === 'object' && rawScoreData._counted === false) {
    return null;
  }

  const effN = isProject
    ? getStudentEffectiveProjectFieldCount(item, studentId)
    : getStudentEffectiveExamFieldCount(item, studentId);
  const { counted } = getNormalizedExamScore(rawScoreData, effN);
  if (!counted) return null;

  if (isProject && isProjectManualGradeMode(item)) {
    const np = storedGradeStringToNotenpunkte(
      isProjectGroupGradeMode(item)
        ? getProjectMemberManualGradeStoredValue(rawScoreData, studentId)
        : getExamManualGradeStoredValue(rawScoreData),
      gs,
    );
    return np !== null ? np : NP_FAIL;
  }
  const memberOv = isProject && isProjectGroupGradeMode(item)
    ? getProjectGroupMemberOverride(rawScoreData, studentId)
    : null;
  const manualActive = isProject && isProjectGroupGradeMode(item)
    ? isProjectGroupMemberManualGradeActive(rawScoreData, studentId)
    : isExamManualGradeActive(rawScoreData);
  if (manualActive) {
    const np = storedGradeStringToNotenpunkte(getExamManualGradeStoredValue(memberOv ?? rawScoreData), gs);
    return np !== null ? np : NP_FAIL;
  }

  const g = isProject
    ? getProjectGradeForStudent(item, studentId, customGradingKeys, gs)
    : getExamGradeForStudent(item, studentId, customGradingKeys, gs);
  if (isPointsBasedGradeSystem(gs)) {
    return g !== null && Number.isFinite(g) ? g : NP_FAIL;
  }
  const np = thresholdClassicGradeToNotenpunkte(g);
  return np !== null ? np : NP_FAIL;
};

function calculateStudentGradesInNotenpunkte(
  studentId,
  exams,
  orals,
  tests,
  weighting,
  halbjahrFilter,
  gfsEntries,
  customGradingKeys,
  testsWritten,
  projects,
  testsAsHalfExam = false,
  testsAsOral = false,
  referatEntries = [],
  oralReferatEntries = [],
  partialWrittenReferatEntries = [],
  referatWrittenUnitWeight = 0,
  partialOralReferatEntries = [],
  referatOralUnitWeight = 0,
  finalPercentReferatEntries = [],
  referatFinalPercent = 0,
  gradeSystem = 'points',
) {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  let examNpSum = 0;
  let examNpCount = 0;

  Object.values(exams).forEach((exam) => {
    const np = getExamLikeNpContribution(exam, studentId, halbjahrFilter, customGradingKeys, gs);
    if (np === null) return;
    examNpSum += np;
    examNpCount += 1;
  });

  Object.values(projects || {}).forEach((project) => {
    if (project.weightingMode !== 'written') return;
    const np = getExamLikeNpContribution(project, studentId, halbjahrFilter, customGradingKeys, gs);
    if (np === null) return;
    const unitW = getProjectPillarUnitWeight(project);
    examNpSum += np * unitW;
    examNpCount += unitW;
  });

  if (testsAsHalfExam && testsWritten) {
    ({ sum: examNpSum, count: examNpCount } = addHalfWeightedTestsToWrittenAggregate(
      studentId,
      tests,
      halbjahrFilter,
      customGradingKeys,
      gs,
      examNpSum,
      examNpCount,
    ));
  }

  if (referatWrittenUnitWeight > 0) {
    ({ sum: examNpSum, count: examNpCount } = addHeldEntriesToWrittenNpAggregate(
      studentId, partialWrittenReferatEntries, halbjahrFilter, examNpSum, examNpCount, referatWrittenUnitWeight, gs,
    ));
  }

  let heldNpSum = 0;
  let heldNpCount = 0;
  ({ sum: heldNpSum, count: heldNpCount } = addHeldEntriesToWrittenNpAggregate(
    studentId, gfsEntries, halbjahrFilter, heldNpSum, heldNpCount, 1, gs,
  ));
  ({ sum: heldNpSum, count: heldNpCount } = addHeldEntriesToWrittenNpAggregate(
    studentId, referatEntries, halbjahrFilter, heldNpSum, heldNpCount, 1, gs,
  ));

  let examAvg = null;
  const examOnlyAvg = examNpCount > 0 ? examNpSum / examNpCount : null;
  const heldOnlyAvg = heldNpCount > 0 ? heldNpSum / heldNpCount : null;
  if (examNpCount > 0 && heldNpCount > 0) {
    examAvg = (examNpSum + heldNpSum) / (examNpCount + heldNpCount);
  } else if (examNpCount > 0) {
    examAvg = examOnlyAvg;
  } else if (heldNpCount > 0) {
    examAvg = heldOnlyAvg;
  }

  let oralNpSum = 0;
  let oralNpCount = 0;
  Object.values(orals).forEach((oral) => {
    if (oral.active === false) return;
    if (oral.grades[studentId]) {
      if (halbjahrFilter && oral.halbjahr !== halbjahrFilter) return;
      const { value, counted } = getNormalizedOralGrade(oral.grades[studentId]);
      if (counted) {
        const np = storedGradeStringToNotenpunkte(value, gs);
        if (np !== null) {
          oralNpSum += np;
          oralNpCount += 1;
        }
      }
    }
  });

  Object.values(projects || {}).forEach((project) => {
    if (project.weightingMode !== 'oral') return;
    const np = getExamLikeNpContribution(project, studentId, halbjahrFilter, customGradingKeys, gs);
    if (np === null) return;
    const unitW = getProjectPillarUnitWeight(project);
    oralNpSum += np * unitW;
    oralNpCount += unitW;
  });

  if (testsAsOral && testsWritten) {
    ({ sum: oralNpSum, count: oralNpCount } = addWeightedTestsToAggregate(
      studentId,
      tests,
      halbjahrFilter,
      customGradingKeys,
      gs,
      oralNpSum,
      oralNpCount,
      1,
    ));
  }

  ({ sum: oralNpSum, count: oralNpCount } = addHeldEntriesToWrittenNpAggregate(
    studentId, oralReferatEntries, halbjahrFilter, oralNpSum, oralNpCount, 1, gs,
  ));

  if (referatOralUnitWeight > 0) {
    ({ sum: oralNpSum, count: oralNpCount } = addHeldEntriesToWrittenNpAggregate(
      studentId, partialOralReferatEntries, halbjahrFilter, oralNpSum, oralNpCount, referatOralUnitWeight, gs,
    ));
  }

  const oralAvg = oralNpCount > 0 ? oralNpSum / oralNpCount : null;

  let testAvg = null;
  if (testsWritten) {
    let testNpSum = 0;
    let testNpCount = 0;
    Object.values(tests).forEach((test) => {
      const scoreMap = test.scores ?? test.errors;
      if (test.active && scoreMap[studentId] !== undefined) {
        if (halbjahrFilter && test.halbjahr !== halbjahrFilter) return;
        const raw = scoreMap[studentId];
        const { counted } = getNormalizedTestScore(raw);
        if (counted) {
          let np = null;
          if (isExamManualGradeActive(raw)) {
            np = storedGradeStringToNotenpunkte(getExamManualGradeStoredValue(raw), gs);
          } else {
            np = getTestGradeForStudent(test, studentId, customGradingKeys, gs);
          }
          if (np !== null) {
            testNpSum += np;
            testNpCount += 1;
          }
        }
      }
    });
    testAvg = testNpCount > 0 ? testNpSum / testNpCount : null;
  }

  const rawWritten = Number(weighting?.written);
  const rawOral = Number(weighting?.oral);
  const rawTests = Number(weighting?.tests);
  const hasAnyValidWeight = Number.isFinite(rawWritten) || Number.isFinite(rawOral) || Number.isFinite(rawTests);
  const written = Number.isFinite(rawWritten) ? rawWritten : (hasAnyValidWeight ? 0 : 2);
  const oral = Number.isFinite(rawOral) ? rawOral : (hasAnyValidWeight ? 0 : 1);
  const wTest = Number.isFinite(rawTests) ? rawTests : (hasAnyValidWeight ? 0 : 1);

  let percentNpAcc = 0;
  let totalPercentWeight = 0;
  Object.values(projects || {}).forEach((project) => {
    if (project.weightingMode !== 'percent') return;
    const pct = Number(project.weightPercent);
    if (!Number.isFinite(pct) || pct <= 0) return;
    const np = getExamLikeNpContribution(project, studentId, halbjahrFilter, customGradingKeys, gs);
    if (np === null) return;
    totalPercentWeight += pct;
    percentNpAcc += np * (pct / 100);
  });
  ({ totalPercentWeight, percentNpAcc } = applyReferatFinalPercentContribution(
    studentId, finalPercentReferatEntries, halbjahrFilter, gs, referatFinalPercent, totalPercentWeight, 0, percentNpAcc,
  ));
  const remainingFactor = Math.max(0, (100 - totalPercentWeight) / 100);

  let finalGrade = null;
  let npAcc = 0;
  let wSum = 0;
  if (examAvg !== null && Number.isFinite(examAvg)) {
    npAcc += examAvg * written;
    wSum += written;
  }
  if (oralAvg !== null && Number.isFinite(oralAvg)) {
    npAcc += oralAvg * oral;
    wSum += oral;
  }
  const includeTestsInFinalWeight = testsWritten && !testsAsHalfExam && !testsAsOral;
  if (testAvg !== null && includeTestsInFinalWeight && Number.isFinite(testAvg)) {
    npAcc += testAvg * wTest;
    wSum += wTest;
  }
  if (wSum > 0) {
    const standardNp = (npAcc / wSum) * remainingFactor;
    const avgNp = standardNp + percentNpAcc;
    finalGrade = Math.min(15, Math.max(0, avgNp));
  } else if (percentNpAcc > 0) {
    finalGrade = Math.min(15, Math.max(0, percentNpAcc));
  }

  const gfsAvg = heldNpCount > 0 ? heldNpSum / heldNpCount : null;

  return {
    examAvg,
    oralAvg,
    gfsAvg,
    testAvg,
    finalGrade,
    valuesAreNotenpunkte: true,
  };
}

export const calculateStudentGrades = (
  studentId,
  exams,
  orals,
  tests,
  weighting,
  halbjahrFilter = null,
  gfsEntries = [],
  customGradingKeys = null,
  gradeSystem = 'classic',
  testsWritten = true,
  projects = {},
  testsAsHalfExam = false,
  testsAsOral = false,
  referatEntries = [],
  oralReferatEntries = [],
  partialWrittenReferatEntries = [],
  referatWrittenUnitWeight = 0,
  partialOralReferatEntries = [],
  referatOralUnitWeight = 0,
  finalPercentReferatEntries = [],
  referatFinalPercent = 0,
) => {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (isPointsBasedGradeSystem(gs)) {
    return calculateStudentGradesInNotenpunkte(
      studentId,
      exams,
      orals,
      tests,
      weighting,
      halbjahrFilter,
      gfsEntries,
      customGradingKeys,
      testsWritten,
      projects,
      testsAsHalfExam,
      testsAsOral,
      referatEntries,
      oralReferatEntries,
      partialWrittenReferatEntries,
      referatWrittenUnitWeight,
      partialOralReferatEntries,
      referatOralUnitWeight,
      finalPercentReferatEntries,
      referatFinalPercent,
      gs,
    );
  }

  let examSum = 0;
  let examCount = 0;
  
  Object.values(exams).forEach((exam) => {
    const g = getExamLikeGradeContribution(exam, studentId, halbjahrFilter, customGradingKeys, gs);
    if (g === null) return;
    examSum += g;
    examCount++;
  });

  Object.values(projects || {}).forEach((project) => {
    if (project.weightingMode !== 'written') return;
    const g = getExamLikeGradeContribution(project, studentId, halbjahrFilter, customGradingKeys, gs);
    if (g === null) return;
    const unitW = getProjectPillarUnitWeight(project);
    examSum += g * unitW;
    examCount += unitW;
  });

  if (testsAsHalfExam && testsWritten) {
    ({ sum: examSum, count: examCount } = addHalfWeightedTestsToWrittenAggregate(
      studentId,
      tests,
      halbjahrFilter,
      customGradingKeys,
      gs,
      examSum,
      examCount,
    ));
  }

  if (referatWrittenUnitWeight > 0) {
    ({ sum: examSum, count: examCount } = addHeldEntriesToClassicAggregate(
      studentId, partialWrittenReferatEntries, halbjahrFilter, gs, examSum, examCount, referatWrittenUnitWeight,
    ));
  }
  
  const examAvgPure = examCount > 0 ? examSum / examCount : null;

  let oralSum = 0;
  let oralCount = 0;
  Object.values(orals).forEach(oral => {
    if (oral.active === false) return;
    if (oral.grades[studentId]) {
      if (halbjahrFilter && oral.halbjahr !== halbjahrFilter) return;
      const { value, counted } = getNormalizedOralGrade(oral.grades[studentId]);
      if (counted) {
        const g = storedGradeStringToClassic(value, gs);
        if (g !== null) {
          oralSum += g;
          oralCount++;
        }
      }
    }
  });

  Object.values(projects || {}).forEach((project) => {
    if (project.weightingMode !== 'oral') return;
    const g = getExamLikeGradeContribution(project, studentId, halbjahrFilter, customGradingKeys, gs);
    if (g === null) return;
    const unitW = getProjectPillarUnitWeight(project);
    oralSum += g * unitW;
    oralCount += unitW;
  });

  if (testsAsOral && testsWritten) {
    ({ sum: oralSum, count: oralCount } = addWeightedTestsToAggregate(
      studentId,
      tests,
      halbjahrFilter,
      customGradingKeys,
      gs,
      oralSum,
      oralCount,
      1,
    ));
  }

  const referatOralStats = getGfsGradeStatsForStudent(studentId, oralReferatEntries, halbjahrFilter, gs);
  if (referatOralStats.gfsCount > 0) {
    oralSum += referatOralStats.gfsSum;
    oralCount += referatOralStats.gfsCount;
  }

  if (referatOralUnitWeight > 0) {
    ({ sum: oralSum, count: oralCount } = addHeldEntriesToClassicAggregate(
      studentId, partialOralReferatEntries, halbjahrFilter, gs, oralSum, oralCount, referatOralUnitWeight,
    ));
  }

  const oralAvg = oralCount > 0 ? oralSum / oralCount : null;

  let testAvg = null;
  if (testsWritten) {
    let testSum = 0;
    let testCount = 0;
    Object.values(tests).forEach((test) => {
      const scoreMap = test.scores ?? test.errors;
      if (test.active && scoreMap[studentId] !== undefined) {
        if (halbjahrFilter && test.halbjahr !== halbjahrFilter) return;
        const { counted } = getNormalizedTestScore(scoreMap[studentId]);
        if (counted) {
          const g = getTestGradeForStudent(test, studentId, customGradingKeys, gs);
          if (g !== null) {
            testSum += g;
            testCount++;
          }
        }
      }
    });
    testAvg = testCount > 0 ? testSum / testCount : null;
  }

  const gfsStats = getGfsGradeStatsForStudent(studentId, gfsEntries, halbjahrFilter, gs);
  const referatStats = getGfsGradeStatsForStudent(studentId, referatEntries, halbjahrFilter, gs);
  const heldSum = gfsStats.gfsSum + referatStats.gfsSum;
  const heldCount = gfsStats.gfsCount + referatStats.gfsCount;
  const heldAvg = heldCount > 0 ? heldSum / heldCount : null;
  const gfsAvg = heldCount > 0 ? heldAvg : null;

  /** Schriftlich: Klausur-Noten + GFS/Referate; jede zählende Note wie eine Klausur im Durchschnitt. */
  let examAvg = null;
  if (examCount > 0 && heldCount > 0) {
    examAvg = (examSum + heldSum) / (examCount + heldCount);
  } else if (examCount > 0) {
    examAvg = examAvgPure;
  } else if (heldCount > 0) {
    examAvg = heldAvg;
  }

  // Endnote (Exakt): gewichtetes arithmetisches Mittel der Teildurchschnitte.
  // Klassisch: Mittelwert in der Notenskala 1–6 (kontinuierlich).
  // Punktesystem: Mittelwert in der Notenpunkteskala 0–15 (pro Säule NP aus dem
  // Teildurchschnitt wie in der Anzeige), danach Rundung und Abbild auf Schulnote.
  const rawWritten = Number(weighting?.written);
  const rawOral = Number(weighting?.oral);
  const rawTests = Number(weighting?.tests);
  const hasAnyValidWeight = Number.isFinite(rawWritten) || Number.isFinite(rawOral) || Number.isFinite(rawTests);
  const written = Number.isFinite(rawWritten) ? rawWritten : (hasAnyValidWeight ? 0 : 2);
  const oral = Number.isFinite(rawOral) ? rawOral : (hasAnyValidWeight ? 0 : 1);
  const wTest = Number.isFinite(rawTests) ? rawTests : (hasAnyValidWeight ? 0 : 1);

  let percentClassicAcc = 0;
  let totalPercentWeight = 0;
  Object.values(projects || {}).forEach((project) => {
    if (project.weightingMode !== 'percent') return;
    const pct = Number(project.weightPercent);
    if (!Number.isFinite(pct) || pct <= 0) return;
    const g = getExamLikeGradeContribution(project, studentId, halbjahrFilter, customGradingKeys, gs);
    if (g === null) return;
    totalPercentWeight += pct;
    percentClassicAcc += g * (pct / 100);
  });
  ({ totalPercentWeight, percentClassicAcc } = applyReferatFinalPercentContribution(
    studentId, finalPercentReferatEntries, halbjahrFilter, gs, referatFinalPercent, totalPercentWeight, percentClassicAcc, 0,
  ));
  const remainingFactor = Math.max(0, (100 - totalPercentWeight) / 100);

  let finalGrade = null;
  let classicAcc = 0;
  let wSum = 0;
  if (examAvg !== null) {
    classicAcc += examAvg * written;
    wSum += written;
  }
  if (oralAvg !== null) {
    classicAcc += oralAvg * oral;
    wSum += oral;
  }
  const includeTestsInFinalWeight = testsWritten && !testsAsHalfExam && !testsAsOral;
  if (testAvg !== null && includeTestsInFinalWeight) {
    classicAcc += testAvg * wTest;
    wSum += wTest;
  }
  if (wSum > 0) {
    finalGrade = (classicAcc / wSum) * remainingFactor + percentClassicAcc;
  } else if (percentClassicAcc > 0) {
    finalGrade = percentClassicAcc;
  }

  if (finalGrade === null) {
    return { examAvg, oralAvg, gfsAvg, testAvg, finalGrade: null, valuesAreNotenpunkte: false };
  }

  return {
    examAvg,
    oralAvg,
    gfsAvg,
    testAvg,
    finalGrade,
    valuesAreNotenpunkte: false,
  };
};

/** Abitur-übliche Zuordnung Notenpunkte (0–15) → Viertelnote (Anzeige Punktesystem). */
export const NOTENPUNKTE_TO_GRADE = Object.freeze({
  15: 1.0,
  14: 1.0,
  13: 1.25,
  12: 1.5,
  11: 1.75,
  10: 2.0,
  9: 2.25,
  8: 2.5,
  7: 2.75,
  6: 3.0,
  5: 3.25,
  4: 3.5,
  3: 3.75,
  2: 4.0,
  1: 5.25,
  0: 6.0,
});

/** Notenpunkte (ganze Zahl 0–15) → Viertelnote */
export const notenpunkteToGrade = (np) => {
  const n = Math.round(Number(np));
  if (!Number.isFinite(n) || n < 0 || n > 15) return null;
  const g = NOTENPUNKTE_TO_GRADE[n];
  return g === undefined ? null : g;
};

/** Viertelnote → nächstliegende Notenpunkte (0–15) für die Anzeige */
export const gradeToNotenpunkte = (grade) => {
  const g = Number(grade);
  if (!Number.isFinite(g)) return null;
  const gq = normalizeQuarterGrade(g);
  let bestNp = null;
  let bestDiff = Infinity;
  for (let np = 0; np <= 15; np += 1) {
    const gg = NOTENPUNKTE_TO_GRADE[np];
    if (gg === undefined) continue;
    const diff = Math.abs(gg - gq);
    if (diff < bestDiff - 1e-12) {
      bestDiff = diff;
      bestNp = np;
    }
  }
  return bestNp;
};

/** Prozent-Bänder des klassischen eingebauten Schlüssels 1–6 (Formel oder lineare Anker). */
export const buildClassicBuiltinPercentBands = (type, maxPoints, thresholdsOverride = null) => {
  const max = Number(maxPoints);
  if (!Number.isFinite(max) || max <= 0) return [];
  const formulaIntercept = getFormulaKeyIntercept(type);
  if (formulaIntercept != null) {
    return buildFormulaBands(max, formulaIntercept);
  }
  const th = resolveGradingThresholds(type, thresholdsOverride);
  return buildBandsFromAnchorThresholds(th, max) ?? [];
};

/**
 * NP-Bänder aus klassischen Prozent-Bändern: Anker (0/5/11/15 NP) ableiten, dazwischen linear.
 * @returns {{ np: number, g: number, lo: number, hi: number }[]}
 */
export const buildNotenpunkteBandsFromClassicBands = (classicBands) => {
  const anchors = deriveNpAnchorsFromClassicBands(classicBands, normalizeQuarterGrade);
  if (!anchors) return [];
  return buildNpBandsFromLinearAnchors(anchors, notenpunkteToGrade);
};

/**
 * NP-Bänder für Plateau 1–3 bzw. Linear 1–3 (4–6): feste %-Anker für 5/11 NP.
 * @returns {{ np: number, g: number, lo: number, hi: number }[]}
 */
export const buildBuiltinNotenpunkteBands = (type, maxPoints, thresholdsOverride = null) => {
  const max = Number(maxPoints);
  if (!Number.isFinite(max) || max <= 0) return [];
  if (!['1', '2', '3', '4', '5', '6'].includes(String(type ?? ''))) return [];

  const anchors = getBuiltinNpPercentAnchors(type, thresholdsOverride);
  if (!anchors) return [];
  return buildNpBandsFromLinearAnchors(anchors, notenpunkteToGrade);
};

/** Notenpunkte aus Prozent für eingebaute Schlüssel 1–6 (NP-Anzeige / Berechnung). */
export const notenpunkteFromBuiltinKeyPercent = (percent, type, maxPoints, thresholdsOverride = null) => {
  const anchors = getBuiltinNpPercentAnchors(type, thresholdsOverride);
  if (!anchors) return null;
  return notenpunkteFromNpAnchors(percent, anchors);
};

/**
 * NP-Bänder wie in der Notenschlüssel-Anzeige (Berechnung + Darstellung).
 * @returns {{ np?: number, g: number, lo: number, hi: number }[]}
 */
export const getGradingKeyNotenpunkteBands = (type, maxPoints, overrideThresholds = null, customKey = null) => {
  const max = Number(maxPoints);
  const keyType = String(type ?? '1');

  if (customKey?.bands?.length && customKey.bands.some((b) => b.np != null && Number.isFinite(Number(b.np)))) {
    return customKey.bands;
  }

  if (customKey && isVorlage1KeyFamilyId(customKey.id) && Number.isFinite(max) && max > 0) {
    return buildNotenpunkteBandsFromClassicBands(buildVorlage1Bands(max));
  }

  if (customKey?.bands?.length) {
    return buildNotenpunkteBandsFromClassicBands(customKey.bands);
  }

  if (keyType === 'abi') {
    return ABI_BAWUE_2026_120_BE_BANDS;
  }

  if (['1', '2', '3', '4', '5', '6'].includes(keyType) && max > 0) {
    return buildBuiltinNotenpunkteBands(keyType, max, overrideThresholds);
  }

  return [];
};

/** Notenpunkte aus Punkten — gleiche Zuordnung wie Notenschlüssel-Tabelle im Punktesystem. */
export const notenpunkteFromGradingKeyPoints = (
  points,
  maxPoints,
  type,
  overrideThresholds = null,
  customKey = null,
) => {
  const max = Number(maxPoints);
  const p = parseLocalizedDecimal(points, NaN);
  if (!Number.isFinite(p) || !Number.isFinite(max) || max <= 0) return null;
  const pts = Math.min(max, Math.max(0, p));
  const percent = (pts / max) * 100;
  const bands = getGradingKeyNotenpunkteBands(type, max, overrideThresholds, customKey);
  if (!bands.length) return null;
  return notenpunkteFromPercentBands(percent, bands);
};

/** Berechnete Note als Speicher-/Anzeigestring (klassisch oder NP). */
export const gradingKeyCalculatedStoredString = (
  points,
  maxPoints,
  type,
  customKey,
  gradeSystem = 'classic',
) => {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (isPointsBasedGradeSystem(gs)) {
    const np = notenpunkteFromGradingKeyPoints(points, maxPoints, type, null, customKey);
    return np !== null ? (isHalfPointsGradeSystem(gs) ? np.toFixed(1) : String(np)) : '';
  }
  const g = calculateGradeFromThresholds(points, maxPoints, type, null, customKey);
  return Number.isFinite(g) ? g.toFixed(2) : '';
};

/** Anzeige einer aus dem Notenschlüssel berechneten Note (NP oder Viertelnote). */
export const formatThresholdCalculatedGrade = (value, gradeSystem = 'classic') => {
  if (value === null || value === undefined) return '-';
  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (isPointsBasedGradeSystem(gs)) {
    return formatGrade(value, gs, { inputScale: 'notenpunkte' });
  }
  return formatGrade(value, gs);
};

/** `formatGrade`-Opts für aus Notenschlüsseln berechnete Werte (Punktesystem: bereits NP). */
export const gradingKeyResultDisplayOpts = (gradeSystem = 'classic') =>
  isPointsBasedGradeSystem(gradeSystem) ? { inputScale: 'notenpunkte' } : undefined;

/** Berechnete Schlüsselnote → Speicherstring (manuell übernehmen). */
export const gradingKeyResultToStoredString = (value, gradeSystem = 'classic') => {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (value === null || value === undefined) return '';
  if (isPointsBasedGradeSystem(gs)) {
    const raw = Number(value);
    if (!Number.isFinite(raw)) return '';
    const clamped = Math.min(15, Math.max(0, raw));
    if (isHalfPointsGradeSystem(gs)) {
      return (Math.round(clamped * 2) / 2).toFixed(1);
    }
    const n = Math.round(clamped);
    return String(n);
  }
  return classicGradeToStoredString(value, gs);
};

/**
 * Klassische Viertelnote → Notenpunkte für die NP-Spalte in Notenschlüsseln.
 * Abweichend von {@link gradeToNotenpunkte}: 1,0 (beste Note im Schlüssel) = 15 NP.
 */
export const classicGradeToGradingKeyNotenpunkte = (grade) => {
  const g = typeof grade === 'number' ? grade : parseFloat(grade);
  if (!Number.isFinite(g)) return null;
  const gq = normalizeQuarterGrade(g);
  if (gq <= 1.0 + 1e-9) return 15;
  return gradeToNotenpunkte(gq);
};

function fmtCalcNum(value, maxFractionDigits = 4) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('de-DE', { maximumFractionDigits: maxFractionDigits });
}

function addWeightedTestsToAggregate(
  studentId,
  tests,
  halbjahrFilter,
  customGradingKeys,
  gs,
  sum,
  count,
  unitWeight = 1,
) {
  let nextSum = sum;
  let nextCount = count;
  const isNp = isPointsBasedGradeSystem(gs);
  Object.values(tests || {}).forEach((test) => {
    if (!test.active) return;
    if (halbjahrFilter && test.halbjahr !== halbjahrFilter) return;
    const scoreMap = test.scores ?? test.errors;
    if (scoreMap?.[studentId] === undefined) return;
    const raw = scoreMap[studentId];
    const { counted } = getNormalizedTestScore(raw);
    if (!counted) return;
    if (isNp) {
      let np = null;
      if (isExamManualGradeActive(raw)) {
        np = storedGradeStringToNotenpunkte(getExamManualGradeStoredValue(raw), gs);
      } else {
        np = getTestGradeForStudent(test, studentId, customGradingKeys, gs);
      }
      if (np !== null) {
        nextSum += np * unitWeight;
        nextCount += unitWeight;
      }
    } else {
      const g = getTestGradeForStudent(test, studentId, customGradingKeys, gs);
      if (g !== null) {
        nextSum += g * unitWeight;
        nextCount += unitWeight;
      }
    }
  });
  return { sum: nextSum, count: nextCount };
}

function addHalfWeightedTestsToWrittenAggregate(
  studentId,
  tests,
  halbjahrFilter,
  customGradingKeys,
  gs,
  sum,
  count,
) {
  return addWeightedTestsToAggregate(
    studentId, tests, halbjahrFilter, customGradingKeys, gs, sum, count, 0.5,
  );
}

function formatWeightedGradePart(item, isNp, gs) {
  const g = isHalfPointsGradeSystem(gs) ? fmtCalcNum(item.grade, 1) : fmtCalcNum(item.grade, isNp ? 0 : 4);
  const w = item.weight ?? 1;
  if (w === 1) return g;
  if (w === 0.5) return `${g}·½`;
  const pct = Math.round(w * 1000) / 10;
  const pctStr = Number.isInteger(pct) ? String(pct) : pct.toFixed(1);
  return `${g}·${pctStr}%`;
}

function formatWeightedGradeSourceLabel(gradeStr, weight) {
  if (weight === 1) return gradeStr;
  if (weight === 0.5) return `${gradeStr} (½)`;
  const pct = Math.round(weight * 1000) / 10;
  const pctStr = Number.isInteger(pct) ? String(pct) : pct.toFixed(1);
  return `${gradeStr} (${pctStr} %)`;
}

function averageLineFromItems(label, key, items, gs = 'classic') {
  if (items.length === 0) return null;
  const normalized = items.map((item) => ({ ...item, weight: item.weight ?? 1 }));
  if (normalized.every((item) => item.weight === 1)) {
    return averageLine(label, key, normalized, gs);
  }
  return averageLineWeighted(label, key, normalized, gs);
}

function averageLineWeighted(label, key, weightedItems, gs = 'classic') {
  if (weightedItems.length === 0) return null;
  const isNp = isPointsBasedGradeSystem(gs);
  const isHalf = isHalfPointsGradeSystem(gs);
  const weightTotal = weightedItems.reduce((acc, item) => acc + item.weight, 0);
  if (weightTotal <= 0) return null;
  const sum = weightedItems.reduce((acc, item) => acc + item.grade * item.weight, 0);
  const avg = sum / weightTotal;
  const gradesPart = weightedItems.map((item) => formatWeightedGradePart(item, isNp, gs)).join(' + ');
  const denomFmt = Number.isInteger(weightTotal) ? String(weightTotal) : fmtCalcNum(weightTotal, 1);
  return {
    key,
    label,
    items: weightedItems,
    average: avg,
    steps: [
      {
        type: 'sources',
        label,
        key,
        items: weightedItems.map((item) => ({
          label: item.label,
          grade: formatWeightedGradeSourceLabel(fmtCalcNum(item.grade, isNp ? (isHalf ? 1 : 0) : 4), item.weight ?? 1),
        })),
      },
      {
        type: 'fraction',
        label: key,
        numerator: gradesPart,
        denominator: denomFmt,
        result: fmtCalcNum(avg, isNp ? (isHalf ? 1 : 2) : 4),
      },
    ],
  };
}

function collectWrittenDetailWithOptionalHalfTests(
  studentId,
  exams,
  projects,
  gfsEntries,
  referatEntries,
  partialWrittenReferatEntries,
  referatWrittenUnitWeight,
  tests,
  halbjahrFilter,
  customGradingKeys,
  gs,
  testsAsHalfExam,
  testsWritten,
) {
  const writtenItems = collectWrittenGradeItems(
    studentId, exams, projects, gfsEntries, referatEntries, partialWrittenReferatEntries, referatWrittenUnitWeight, halbjahrFilter, customGradingKeys, gs,
  ).map((item) => ({ ...item, weight: item.weight ?? 1 }));
  const testItems = testsAsHalfExam && testsWritten
    ? collectTestGradeItems(studentId, tests, halbjahrFilter, customGradingKeys, gs).map((item) => ({
      ...item,
      weight: 0.5,
      label: `${item.label} (½)`,
    }))
    : [];
  return averageLineFromItems('Schriftlich', 'S', [...writtenItems, ...testItems], gs);
}

function collectOralDetailWithOptionalTests(
  studentId,
  orals,
  projects,
  tests,
  halbjahrFilter,
  customGradingKeys,
  gs,
  testsAsOral,
  testsWritten,
  oralReferatEntries = [],
  partialOralReferatEntries = [],
  referatOralUnitWeight = 0,
  finalPercentReferatEntries = [],
  referatFinalPercent = 0,
) {
  const oralItems = collectOralGradeItems(
    studentId, orals, projects, halbjahrFilter, customGradingKeys, gs,
  ).map((item) => ({ ...item, weight: item.weight ?? 1 }));
  appendHeldLeistungGradeItems(oralItems, oralReferatEntries, studentId, halbjahrFilter, gs, 'Referat', 'Referat');
  if (referatOralUnitWeight > 0) {
    appendHeldLeistungGradeItems(
      oralItems, partialOralReferatEntries, studentId, halbjahrFilter, gs, 'Referat', 'Referat', referatOralUnitWeight,
    );
  }
  const testItems = testsAsOral && testsWritten
    ? collectTestGradeItems(studentId, tests, halbjahrFilter, customGradingKeys, gs).map((item) => ({
      ...item,
      weight: 1,
      label: `${item.label} (Test)`,
    }))
    : [];
  return averageLineFromItems('Mündlich', 'M', [...oralItems, ...testItems], gs);
}

function collectWrittenGradeItems(studentId, exams, projects, gfsEntries, referatEntries, partialWrittenReferatEntries, referatWrittenUnitWeight, halbjahrFilter, customGradingKeys, gs) {
  const items = [];
  const isNp = isPointsBasedGradeSystem(gs);
  Object.entries(exams || {}).forEach(([id, exam]) => {
    if (isNp) {
      const np = getExamLikeNpContribution(exam, studentId, halbjahrFilter, customGradingKeys, gs);
      if (np !== null) items.push({ label: `KA ${id}`, grade: np, np });
    } else {
      const grade = getExamLikeGradeContribution(exam, studentId, halbjahrFilter, customGradingKeys, gs);
      if (grade !== null) items.push({ label: `KA ${id}`, grade });
    }
  });
  appendHeldLeistungGradeItems(items, gfsEntries, studentId, halbjahrFilter, gs, 'GFS', 'GFS');
  appendHeldLeistungGradeItems(items, referatEntries, studentId, halbjahrFilter, gs, 'Referat', 'Referat');
  if (referatWrittenUnitWeight > 0) {
    appendHeldLeistungGradeItems(
      items, partialWrittenReferatEntries, studentId, halbjahrFilter, gs, 'Referat', 'Referat', referatWrittenUnitWeight,
    );
  }
  Object.entries(projects || {}).forEach(([id, project]) => {
    if (project.weightingMode !== 'written') return;
    const unitW = getProjectPillarUnitWeight(project);
    const suffix = formatProjectPillarWeightSuffix(project);
    if (isNp) {
      const np = getExamLikeNpContribution(project, studentId, halbjahrFilter, customGradingKeys, gs);
      if (np !== null) {
        items.push({
          label: `${project.name || `Projekt ${id}`}${suffix}`,
          grade: np,
          np,
          weight: unitW,
        });
      }
    } else {
      const grade = getExamLikeGradeContribution(project, studentId, halbjahrFilter, customGradingKeys, gs);
      if (grade !== null) {
        items.push({
          label: `${project.name || `Projekt ${id}`}${suffix}`,
          grade,
          weight: unitW,
        });
      }
    }
  });
  return items;
}

function collectOralGradeItems(studentId, orals, projects, halbjahrFilter, customGradingKeys, gs) {
  const items = [];
  const isNp = isPointsBasedGradeSystem(gs);
  Object.values(orals || {}).forEach((oral) => {
    if (oral.active === false) return;
    if (halbjahrFilter && oral.halbjahr !== halbjahrFilter) return;
    const { value, counted } = getNormalizedOralGrade(oral.grades?.[studentId]);
    if (!counted) return;
    if (isNp) {
      const np = storedGradeStringToNotenpunkte(value, gs);
      if (np === null) return;
      items.push({ label: oral.name || 'Mündlich', grade: np, np });
    } else {
      const grade = storedGradeStringToClassic(value, gs);
      if (grade === null) return;
      items.push({ label: oral.name || 'Mündlich', grade });
    }
  });
  Object.entries(projects || {}).forEach(([id, project]) => {
    if (project.weightingMode !== 'oral') return;
    const unitW = getProjectPillarUnitWeight(project);
    const suffix = formatProjectPillarWeightSuffix(project);
    if (isNp) {
      const np = getExamLikeNpContribution(project, studentId, halbjahrFilter, customGradingKeys, gs);
      if (np !== null) {
        items.push({
          label: `${project.name || `Projekt ${id}`}${suffix}`,
          grade: np,
          np,
          weight: unitW,
        });
      }
    } else {
      const grade = getExamLikeGradeContribution(project, studentId, halbjahrFilter, customGradingKeys, gs);
      if (grade !== null) {
        items.push({
          label: `${project.name || `Projekt ${id}`}${suffix}`,
          grade,
          weight: unitW,
        });
      }
    }
  });
  return items;
}

function collectTestGradeItems(studentId, tests, halbjahrFilter, customGradingKeys, gs) {
  const items = [];
  const isNp = isPointsBasedGradeSystem(gs);
  Object.values(tests || {}).forEach((test) => {
    if (!test.active) return;
    if (halbjahrFilter && test.halbjahr !== halbjahrFilter) return;
    const scoreMap = test.scores ?? test.errors;
    if (scoreMap?.[studentId] === undefined) return;
    const raw = scoreMap[studentId];
    const { counted } = getNormalizedTestScore(raw);
    if (!counted) return;
    if (isNp) {
      let np = null;
      if (isExamManualGradeActive(raw)) {
        np = storedGradeStringToNotenpunkte(getExamManualGradeStoredValue(raw), gs);
      } else {
        np = getTestGradeForStudent(test, studentId, customGradingKeys, gs);
      }
      if (np !== null) items.push({ label: test.name || 'Test', grade: np, np });
    } else {
      const grade = getTestGradeForStudent(test, studentId, customGradingKeys, gs);
      if (grade !== null) items.push({ label: test.name || 'Test', grade });
    }
  });
  return items;
}

function averageLine(label, key, items, gs = 'classic') {
  if (items.length === 0) return null;
  const isNp = isPointsBasedGradeSystem(gs);
  const isHalf = isHalfPointsGradeSystem(gs);
  const sum = items.reduce((acc, item) => acc + item.grade, 0);
  const avg = sum / items.length;
  const gradesPart = items.map((item) => fmtCalcNum(item.grade, isNp ? (isHalf ? 1 : 0) : 4)).join(' + ');
  return {
    key,
    label,
    items,
    average: avg,
    steps: [
      {
        type: 'sources',
        label,
        key,
        items: items.map((item) => ({
          label: item.label,
          grade: fmtCalcNum(item.grade, isNp ? (isHalf ? 1 : 0) : 4),
        })),
      },
      {
        type: 'fraction',
        label: key,
        numerator: gradesPart,
        denominator: String(items.length),
        result: fmtCalcNum(avg, isNp ? (isHalf ? 1 : 2) : 4),
      },
    ],
  };
}

/**
 * Allgemeine Berechnungsvorschrift für einen Schüler (nur tatsächlich genutzte Säulen/Projekte).
 */
function buildStudentGeneralFormula({
  pillars,
  percentContributions,
  gradeSystem,
}) {
  const hasPillars = pillars.length > 0;
  const hasPercent = percentContributions.length > 0;

  let mode = 'none';
  if (isPointsBasedGradeSystem(gradeSystem)) {
    if (hasPillars) mode = hasPercent ? 'points_pillars_percent' : 'points_pillars';
    else if (hasPercent) mode = 'points_percent_only';
  } else if (hasPillars) {
    mode = hasPercent ? 'classic_pillars_percent' : 'classic_pillars';
  } else if (hasPercent) {
    mode = 'classic_percent_only';
  }

  return {
    pillars: pillars.map((pillar) => ({
      key: pillar.key,
      weight: pillar.weight,
      label: pillar.label,
    })),
    percentProjects: percentContributions.map((entry) => ({
      id: entry.id,
      name: entry.name,
    })),
    mode,
    gradeSystem,
  };
}

/**
 * Konkrete Berechnungsschritte für die Gesamtübersicht (ein Schüler, optional Halbjahr-Filter).
 */
export function getStudentGradeCalculationBreakdown(
  studentId,
  exams,
  orals,
  tests,
  weighting,
  halbjahrFilter = null,
  gfsEntries = [],
  customGradingKeys = null,
  gradeSystem = 'classic',
  testsWritten = true,
  projects = {},
  testsAsHalfExam = false,
  testsAsOral = false,
  referatEntries = [],
  oralReferatEntries = [],
  partialWrittenReferatEntries = [],
  referatWrittenUnitWeight = 0,
  partialOralReferatEntries = [],
  referatOralUnitWeight = 0,
  finalPercentReferatEntries = [],
  referatFinalPercent = 0,
) {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  const { examAvg, oralAvg, testAvg, finalGrade } = calculateStudentGrades(
    studentId,
    exams,
    orals,
    tests,
    weighting,
    halbjahrFilter,
    gfsEntries,
    customGradingKeys,
    gs,
    testsWritten,
    projects,
    testsAsHalfExam,
    testsAsOral,
    referatEntries,
    oralReferatEntries,
    partialWrittenReferatEntries,
    referatWrittenUnitWeight,
    partialOralReferatEntries,
    referatOralUnitWeight,
    finalPercentReferatEntries,
    referatFinalPercent,
  );

  const rawWritten = Number(weighting?.written);
  const rawOral = Number(weighting?.oral);
  const rawTests = Number(weighting?.tests);
  const hasAnyValidWeight = Number.isFinite(rawWritten) || Number.isFinite(rawOral) || Number.isFinite(rawTests);
  const written = Number.isFinite(rawWritten) ? rawWritten : (hasAnyValidWeight ? 0 : 2);
  const oral = Number.isFinite(rawOral) ? rawOral : (hasAnyValidWeight ? 0 : 1);
  const wTest = Number.isFinite(rawTests) ? rawTests : (hasAnyValidWeight ? 0 : 1);
  const includeTestsInFinalWeight = testsWritten && !testsAsHalfExam && !testsAsOral;

  const writtenDetail = collectWrittenDetailWithOptionalHalfTests(
    studentId, exams, projects, gfsEntries, referatEntries, partialWrittenReferatEntries, referatWrittenUnitWeight, tests, halbjahrFilter, customGradingKeys, gs, testsAsHalfExam, testsWritten,
  );
  const oralDetail = collectOralDetailWithOptionalTests(
    studentId, orals, projects, tests, halbjahrFilter, customGradingKeys, gs, testsAsOral, testsWritten, oralReferatEntries, partialOralReferatEntries, referatOralUnitWeight,
  );
  const testDetail = includeTestsInFinalWeight
    ? averageLine('Tests', 'T', collectTestGradeItems(studentId, tests, halbjahrFilter, customGradingKeys, gs), gs)
    : null;

  const pillars = [];
  if (examAvg !== null && Number.isFinite(examAvg)) {
    pillars.push({ key: 'S', label: 'Schriftlich', value: examAvg, weight: written });
  }
  if (oralAvg !== null && Number.isFinite(oralAvg)) {
    pillars.push({ key: 'M', label: 'Mündlich', value: oralAvg, weight: oral });
  }
  if (includeTestsInFinalWeight && testAvg !== null && Number.isFinite(testAvg)) {
    pillars.push({ key: 'T', label: 'Tests', value: testAvg, weight: wTest });
  }

  const percentContributions = [];
  let totalPercentWeight = 0;
  let percentClassicAcc = 0;
  let percentNpAcc = 0;
  Object.entries(projects || {}).forEach(([id, project]) => {
    if (!project.active || project.weightingMode !== 'percent') return;
    if (halbjahrFilter && project.halbjahr !== halbjahrFilter) return;
    const pct = Number(project.weightPercent);
    if (!Number.isFinite(pct) || pct <= 0) return;
    if (isPointsBasedGradeSystem(gs)) {
      const np = getExamLikeNpContribution(project, studentId, halbjahrFilter, customGradingKeys, gs);
      if (np === null) return;
      totalPercentWeight += pct;
      const npContribution = np * (pct / 100);
      percentNpAcc += npContribution;
      percentContributions.push({
        id,
        name: project.name || `Projekt ${id}`,
        percent: pct,
        grade: np,
        np,
        npContribution,
      });
      return;
    }
    const grade = getExamLikeGradeContribution(project, studentId, halbjahrFilter, customGradingKeys, gs);
    if (grade === null) return;
    totalPercentWeight += pct;
    const classicContribution = grade * (pct / 100);
    percentClassicAcc += classicContribution;
    percentContributions.push({
      id,
      name: project.name || `Projekt ${id}`,
      percent: pct,
      grade,
      classicContribution,
    });
  });

  if (referatFinalPercent > 0) {
    const referatStats = getGfsGradeStatsForStudent(studentId, finalPercentReferatEntries, halbjahrFilter, gs);
    if (referatStats.gfsCount > 0) {
      const pct = referatFinalPercent;
      totalPercentWeight += pct;
      if (isPointsBasedGradeSystem(gs)) {
        const npAvg = getHeldReferatNpAverage(studentId, finalPercentReferatEntries, halbjahrFilter);
        if (npAvg !== null) {
          const npContribution = npAvg * (pct / 100);
          percentNpAcc += npContribution;
          percentContributions.push({
            id: 'referat',
            name: 'Referat',
            percent: pct,
            grade: npAvg,
            np: npAvg,
            npContribution,
          });
        }
      } else {
        const classicContribution = referatStats.gfsAvg * (pct / 100);
        percentClassicAcc += classicContribution;
        percentContributions.push({
          id: 'referat',
          name: 'Referat',
          percent: pct,
          grade: referatStats.gfsAvg,
          classicContribution,
        });
      }
    }
  }

  const remainingFactor = Math.max(0, (100 - totalPercentWeight) / 100);
  const wSum = pillars.reduce((sum, pillar) => sum + pillar.weight, 0);
  const steps = [];
  const generalFormula = buildStudentGeneralFormula({
    pillars,
    percentContributions,
    gradeSystem: gs,
  });
  const pushGeneralFinalStep = () => {
    if (generalFormula.mode !== 'none') {
      steps.push({ type: 'generalFinal', generalFormula });
    }
  };

  if (writtenDetail) steps.push(...writtenDetail.steps);
  if (oralDetail) steps.push(...oralDetail.steps);
  if (testDetail) steps.push(...testDetail.steps);

  if (percentContributions.length > 0) {
    steps.push({
      type: 'restFactor',
      totalPercent: fmtCalcNum(totalPercentWeight, 0),
      result: fmtCalcNum(remainingFactor),
    });
  }

  steps.push({
    type: 'text',
    text: `Gewichte: w_S = ${fmtCalcNum(written, 0)}, w_M = ${fmtCalcNum(oral, 0)}${
      includeTestsInFinalWeight ? `, w_T = ${fmtCalcNum(wTest, 0)}` : ''
    }`,
  });

  if (isPointsBasedGradeSystem(gs)) {
    const npPillars = pillars.map((pillar) => ({
      ...pillar,
      np: pillar.value,
    }));

    if (wSum > 0 && npPillars.length > 0) {
      pushGeneralFinalStep();
      const npAcc = npPillars.reduce((sum, pillar) => sum + pillar.np * pillar.weight, 0);
      const numeratorTerms = npPillars.map((pillar) => `${fmtCalcNum(pillar.weight, 0)} · ${fmtCalcNum(pillar.np, 2)}`).join(' + ');
      const denomTerms = npPillars.map((pillar) => fmtCalcNum(pillar.weight, 0)).join(' + ');
      const standardNp = (npAcc / wSum) * remainingFactor;
      const avgNp = standardNp + percentNpAcc;
      const roundedNp = Math.round(Math.min(15, Math.max(0, avgNp)));

      if (percentContributions.length > 0) {
        steps.push({
          type: 'fraction',
          label: 'NP_standard',
          numerator: numeratorTerms,
          denominator: denomTerms,
          factor: fmtCalcNum(remainingFactor),
          result: fmtCalcNum(standardNp, 2),
        });
        percentContributions.forEach((entry) => {
          steps.push({
            type: 'mulFraction',
            prefix: `${entry.name} (NP = ${fmtCalcNum(entry.np, 0)}, Anteil ${fmtCalcNum(entry.percent, 0)} %)`,
            left: fmtCalcNum(entry.np, 0),
            percent: fmtCalcNum(entry.percent, 0),
            result: fmtCalcNum(entry.npContribution, 2),
          });
        });
        steps.push({
          type: 'sum',
          label: 'NP_end',
          parts: [fmtCalcNum(standardNp, 2), fmtCalcNum(percentNpAcc, 2)],
          result: fmtCalcNum(avgNp, 2),
        });
      } else {
        steps.push({
          type: 'fraction',
          label: 'NP_end',
          numerator: numeratorTerms,
          denominator: denomTerms,
          result: fmtCalcNum(avgNp, 2),
        });
      }
      steps.push({ type: 'text', text: `NP_end (gerundet) = ${fmtCalcNum(roundedNp, 0)}` });
      if (finalGrade !== null) {
        steps.push({
          type: 'text',
          text: `Endnote (Exakt) = NP ${fmtCalcNum(finalGrade, 2)}`,
        });
      }
    } else if (percentNpAcc > 0) {
      pushGeneralFinalStep();
      const roundedNp = Math.round(Math.min(15, Math.max(0, percentNpAcc)));
      percentContributions.forEach((entry) => {
        steps.push({
          type: 'mulFraction',
          prefix: entry.name,
          left: fmtCalcNum(entry.np, 0),
          percent: fmtCalcNum(entry.percent, 0),
          result: fmtCalcNum(entry.npContribution, 2),
        });
      });
      steps.push({
        type: 'text',
        text: `NP_end = ${fmtCalcNum(percentNpAcc, 2)} → gerundet ${fmtCalcNum(roundedNp, 0)}`,
      });
      if (finalGrade !== null) {
        steps.push({
          type: 'text',
          text: `Endnote (Exakt) = NP ${fmtCalcNum(finalGrade, 2)}`,
        });
      }
    } else {
      steps.push({ type: 'text', text: 'Keine zählenden Noten für die Endnote in dieser Auswahl.' });
    }
  } else if (wSum > 0) {
    pushGeneralFinalStep();
    const weightedSum = pillars.reduce((sum, pillar) => sum + pillar.weight * pillar.value, 0);
    const numeratorTerms = pillars.map((pillar) => `${fmtCalcNum(pillar.weight, 0)} · ${fmtCalcNum(pillar.value)}`).join(' + ');
    const denomTerms = pillars.map((pillar) => fmtCalcNum(pillar.weight, 0)).join(' + ');
    const standardPart = (weightedSum / wSum) * remainingFactor;

    if (percentContributions.length > 0) {
      steps.push({
        type: 'fraction',
        label: 'Standardanteil',
        numerator: numeratorTerms,
        denominator: denomTerms,
        factor: fmtCalcNum(remainingFactor),
        result: fmtCalcNum(standardPart),
      });
      percentContributions.forEach((entry) => {
        steps.push({
          type: 'mulFraction',
          prefix: entry.name,
          left: fmtCalcNum(entry.grade),
          percent: fmtCalcNum(entry.percent, 0),
          result: fmtCalcNum(entry.classicContribution),
        });
      });
      steps.push({
        type: 'sum',
        label: 'Endnote (Exakt)',
        parts: [fmtCalcNum(standardPart), fmtCalcNum(percentClassicAcc)],
        result: fmtCalcNum(finalGrade),
      });
    } else {
      steps.push({
        type: 'fraction',
        label: 'Endnote (Exakt)',
        numerator: numeratorTerms,
        denominator: denomTerms,
        result: fmtCalcNum(finalGrade),
      });
    }
  } else if (percentClassicAcc > 0) {
    pushGeneralFinalStep();
    percentContributions.forEach((entry) => {
      steps.push({
        type: 'mulFraction',
        prefix: entry.name,
        left: fmtCalcNum(entry.grade),
        percent: fmtCalcNum(entry.percent, 0),
        result: fmtCalcNum(entry.classicContribution),
      });
    });
    steps.push({ type: 'text', text: `Endnote (Exakt) = ${fmtCalcNum(percentClassicAcc)}` });
  } else {
    steps.push({ type: 'text', text: 'Keine zählenden Noten für die Endnote in dieser Auswahl.' });
  }

  return {
    examAvg,
    oralAvg,
    testAvg,
    finalGrade,
    weights: { written, oral, tests: wTest },
    testsWritten,
    remainingFactor,
    totalPercentWeight,
    wSum,
    percentContributions,
    pillars,
    writtenDetail,
    oralDetail,
    testDetail,
    steps,
    gradeSystem: gs,
    valuesAreNotenpunkte: isPointsBasedGradeSystem(gs),
  };
}

/** Kurs-Notensystem aus API/State robust als `classic` | `points` | `points_half` erkennen. */
export const normalizeCourseGradeSystem = (raw) => {
  const s = String(raw ?? 'classic').trim().toLowerCase();
  if (s === 'points_half' || s === 'points-half' || s === 'punkte_halb' || s === 'punktesystem_halb' || s === 'np_halb') {
    return 'points_half';
  }
  if (s === 'points' || s === 'punkte' || s === 'punktesystem' || s === 'notenpunkte' || s === 'np') return 'points';
  return 'classic';
};

/** Prüft, ob ein Notenpunkte-System (ganzzahlig oder halbschrittig 0–15) vorliegt. */
export const isPointsBasedGradeSystem = (gradeSystem) => {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  return gs === 'points' || gs === 'points_half';
};

/** Prüft, ob das halbschrittige Notenpunkte-System (0,5-Schritte) aktiv ist. */
export const isHalfPointsGradeSystem = (gradeSystem) => {
  return normalizeCourseGradeSystem(gradeSystem) === 'points_half';
};

/** Prüft, ob ein Fachname dem Fach Sport entspricht (case-insensitive). */
export const isSportSubject = (subject) => {
  const s = String(subject ?? '').trim();
  return /^sport($|[\s\-_/(])/i.test(s);
};

/**
 * Gespeicherter Noten-String → Notenpunkte 0–15 (Punktesystem direkt) bzw. Mapping (klassisch).
 */
export const storedGradeStringToNotenpunkte = (raw, gradeSystem = 'classic') => {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (raw === undefined || raw === null || raw === '') return null;
  const s = String(raw).trim().replace(',', '.');
  if (gs === 'points_half') {
    const n = parseFloat(s);
    if (!Number.isFinite(n) || n < 0 || n > 15) return null;
    return Math.round(n * 2) / 2;
  }
  if (gs === 'points') {
    if (s.includes('.')) {
      const g = parseFloat(s);
      return Number.isFinite(g) ? gradeToNotenpunkte(g) : null;
    }
    const np = Math.round(parseFloat(s));
    if (!Number.isFinite(np) || np < 0 || np > 15) return null;
    return np;
  }
  const g = parseFloat(s);
  if (!Number.isFinite(g)) return null;
  return gradeToNotenpunkte(g);
};

/** Aus Notenschlüssel berechnete Viertelnote → Notenpunkte (nur Einzelwerte, nicht Mittel über Viertelnoten). */
export const thresholdClassicGradeToNotenpunkte = (classicGrade) => {
  if (classicGrade === null || classicGrade === undefined) return null;
  const g = typeof classicGrade === 'number' ? classicGrade : parseFloat(classicGrade);
  if (!Number.isFinite(g)) return null;
  return gradeToNotenpunkte(g);
};

/**
 * Gespeicherter Noten-String je nach Kurs-Notensystem → klassische Viertelnote (für Mittelwerte / Farben).
 * Punktesystem in der DB: ganze Zahlen 0–15; klassisch: Viertelnote als Text.
 */
export const storedGradeStringToClassic = (raw, gradeSystem = 'classic') => {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (raw === undefined || raw === null || raw === '') return null;
  const s = String(raw).trim().replace(',', '.');
  if (gs === 'points_half') {
    const n = parseFloat(s);
    if (!Number.isFinite(n) || n < 0 || n > 15) return null;
    const np = Math.round(n * 2) / 2;
    const floorNp = Math.floor(np);
    const ceilNp = Math.ceil(np);
    if (floorNp === ceilNp) {
      return notenpunkteToGrade(floorNp);
    }
    const gFloor = notenpunkteToGrade(floorNp);
    const gCeil = notenpunkteToGrade(ceilNp);
    if (gFloor === null || gCeil === null) return null;
    return (gFloor + gCeil) / 2;
  }
  if (gs === 'points') {
    // Legacy: früher wurden hier noch Viertelnoten als Text gespeichert (z. B. "3,25")
    if (s.includes('.')) {
      const g = parseFloat(s);
      return Number.isFinite(g) ? g : null;
    }
    const np = Math.round(parseFloat(s));
    if (!Number.isFinite(np) || np < 0 || np > 15) return null;
    return notenpunkteToGrade(np);
  }
  const g = parseFloat(s);
  if (!Number.isFinite(g)) return null;
  return g;
};

/** Klassische Viertelnote → Speicherstring für das gewählte Notensystem (Datenbank). */
export const classicGradeToStoredString = (classic, gradeSystem = 'classic') => {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (classic === null || classic === undefined) return '';
  const num = Number(classic);
  if (!Number.isFinite(num)) return '';
  if (gs === 'points_half') {
    let bestNp = null;
    let bestDiff = Infinity;
    for (let np = 0; np <= 15; np += 0.5) {
      const fl = Math.floor(np);
      const ce = Math.ceil(np);
      const gNp = fl === ce ? NOTENPUNKTE_TO_GRADE[fl] : (NOTENPUNKTE_TO_GRADE[fl] + NOTENPUNKTE_TO_GRADE[ce]) / 2;
      if (gNp === undefined) continue;
      const diff = Math.abs(gNp - num);
      if (diff < bestDiff - 1e-12) {
        bestDiff = diff;
        bestNp = np;
      }
    }
    return bestNp === null ? '' : bestNp.toFixed(1);
  }
  const g = normalizeQuarterGrade(num);
  if (gs === 'points') {
    const np = gradeToNotenpunkte(g);
    return np === null ? '' : String(np);
  }
  return g.toFixed(2);
};

/** Beim Wechsel des Kurs-Notensystems: einen gespeicherten Wert in die andere Kodierung überführen. */
export const migrateStoredGradeString = (raw, fromSystem, toSystem) => {
  const from = normalizeCourseGradeSystem(fromSystem);
  const to = normalizeCourseGradeSystem(toSystem);
  if (from === to) return raw === undefined || raw === null ? '' : String(raw).trim();
  if (raw === undefined || raw === null || String(raw).trim() === '') return '';

  if (from === 'points' && to === 'points_half') {
    const np = storedGradeStringToNotenpunkte(raw, 'points');
    return np === null ? '' : np.toFixed(1);
  }
  if (from === 'points_half' && to === 'points') {
    const np = storedGradeStringToNotenpunkte(raw, 'points_half');
    return np === null ? '' : String(Math.round(np));
  }

  const classic = storedGradeStringToClassic(raw, from);
  if (classic === null) return String(raw).trim();
  return classicGradeToStoredString(classic, to);
};

/** Ein mündlicher Noteneintrag (`grades[sid]`) zwischen Notensystemen migrieren. */
export const migrateOralGradeEntry = (prevData, fromSystem, toSystem) => {
  const from = normalizeCourseGradeSystem(fromSystem);
  const to = normalizeCourseGradeSystem(toSystem);
  if (from === to) return prevData;
  if (prevData === undefined || prevData === null) return prevData;
  if (typeof prevData === 'object') {
    let changed = false;
    let nextValue = prevData.value;
    if (nextValue !== '' && nextValue !== undefined && nextValue !== null) {
      const nv = migrateStoredGradeString(String(nextValue), from, to);
      if (nv !== String(nextValue)) {
        nextValue = nv;
        changed = true;
      }
    }
    let nextWeekGrades = prevData.weekGrades;
    if (Array.isArray(nextWeekGrades)) {
      const migratedWg = nextWeekGrades.map((wg) => (wg == null || wg === '' ? wg : migrateStoredGradeString(String(wg), from, to)));
      if (JSON.stringify(migratedWg) !== JSON.stringify(nextWeekGrades)) {
        nextWeekGrades = migratedWg;
        changed = true;
      }
    }
    if (changed) {
      return { ...prevData, value: nextValue, ...(nextWeekGrades ? { weekGrades: nextWeekGrades } : {}) };
    }
    return prevData;
  }
  const nv = migrateStoredGradeString(String(prevData), from, to);
  if (nv === String(prevData)) return prevData;
  return nv;
};

/** Note schlechter als 4.0 (klassisch) bzw. NP 0–4 (Punktesystem) → für rote Zahlenfarbe. */
export const isGradeWorseThan4 = (grade, gradeSystem = 'classic', opts) => {
  if (grade === null || grade === undefined) return false;
  const g = typeof grade === 'number' ? grade : parseFloat(grade);
  if (Number.isNaN(g)) return false;
  if (isPointsBasedGradeSystem(gradeSystem)) {
    const np = opts?.inputScale === 'notenpunkte'
      ? Math.round(Math.min(15, Math.max(0, g)))
      : gradeToNotenpunkte(g);
    return np !== null && np <= 4;
  }
  return g > 4;
};

/** Drei Stufen ohne Abstufung: grün (&lt; 3,0), orange (3,0–4,0), rot (&gt; 4,0). */
export function classicGradeColorTier(grade) {
  const g = typeof grade === 'number' ? grade : parseFloat(grade);
  if (!Number.isFinite(g)) return null;
  if (g > 4) return 'red';
  if (g >= 3) return 'orange';
  if (g >= 1) return 'green';
  return null;
}

/** Notenpunkte-Farbstufe über äquivalente Viertelnote (gleiche drei Stufen wie klassisch). */
export function notenpunkteColorTier(np) {
  const g = notenpunkteToGrade(np);
  return classicGradeColorTier(g);
}

const GRADE_CELL_BG = {
  green: '#dcfce7',
  orange: '#fef9c3',
  red: '#fee2e2',
};

const GRADE_CELL_TEXT = {
  green: '#4ade80',
  orange: '#facc15',
  red: '#f87171',
};

function gradeColorTier(grade, gradeSystem = 'classic', opts) {
  const g = typeof grade === 'number' ? grade : parseFloat(grade);
  if (Number.isNaN(g)) return null;
  if (isPointsBasedGradeSystem(gradeSystem)) {
    const np = opts?.inputScale === 'notenpunkte'
      ? Math.round(Math.min(15, Math.max(0, g)))
      : gradeToNotenpunkte(g);
    if (np === null) return null;
    return notenpunkteColorTier(np);
  }
  return classicGradeColorTier(g);
}

/** Balkenfarbe für NP-Verteilungsdiagramme (drei Stufen wie Übersicht). */
export function barColorForNotenpunkte(np) {
  const tier = notenpunkteColorTier(np);
  if (!tier) return 'hsl(var(--muted))';
  if (tier === 'green') return 'hsl(var(--success-hsl))';
  if (tier === 'orange') return '#facc15';
  return 'var(--danger)';
}

/** Undurchsichtige Pastell-Hintergründe für Notenzellen (klassisch/Punkte: grün, orange, rot). */
export const getGradeCellBackground = (grade, gradeSystem = 'classic', opts) => {
  if (grade === null || grade === undefined) return undefined;
  const tier = gradeColorTier(grade, gradeSystem, opts);
  if (!tier) return undefined;
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  if (isDark) return undefined;
  return GRADE_CELL_BG[tier];
};

export const getGradeTextColor = (grade, gradeSystem = 'classic', opts) => {
  if (grade === null || grade === undefined) return undefined;
  const tier = gradeColorTier(grade, gradeSystem, opts);
  if (!tier) return undefined;
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  if (isDark) return undefined;
  return GRADE_CELL_TEXT[tier];
};

/**
 * @param {unknown} grade — Note 1–6 (Viertel), oder bei `opts.inputScale === 'notenpunkte'` bereits 0–15
 * @param {'classic'|'points'|'points_half'} [gradeSystem] — bei `points` / `points_half` Anzeige als Notenpunkte 0–15
 * @param {{ inputScale?: 'classic'|'notenpunkte' }} [opts] — `notenpunkte`: Wert ist schon NP-Skala (z. B. Abitur-Mündlich)
 */
export const formatGrade = (grade, gradeSystem = 'classic', opts) => {
  const o = opts ?? {};
  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (grade === null || grade === undefined) return '-';
  const g = typeof grade === 'number' ? grade : parseFloat(String(grade).replace(',', '.'));
  if (Number.isNaN(g)) return '-';
  const inputScale = o.inputScale === 'notenpunkte' ? 'notenpunkte' : 'classic';
  if (gs === 'points_half') {
    if (inputScale === 'notenpunkte') {
      const clamped = Math.min(15, Math.max(0, g));
      return (Math.round(clamped * 2) / 2).toFixed(1);
    }
    const np = gradeToNotenpunkte(g);
    return np === null ? '-' : (Math.round(np * 2) / 2).toFixed(1);
  }
  if (gs === 'points') {
    if (inputScale === 'notenpunkte') {
      const n = Math.round(Math.min(15, Math.max(0, g)));
      return String(n);
    }
    const np = gradeToNotenpunkte(g);
    return np === null ? '-' : String(np);
  }
  if (inputScale === 'notenpunkte') {
    const npr = Math.round(Math.min(15, Math.max(0, g)));
    const gg = notenpunkteToGrade(npr);
    return gg === null ? '-' : gg.toFixed(2);
  }
  return g.toFixed(2);
};

/** Anzeige berechneter Übersichtswerte (Mittelwerte/Endnote aus `calculateStudentGrades`). */
export const formatCalculatedGradeValue = (value, gradeSystem = 'classic', valuesAreNotenpunkte = false, opts) => {
  if (value === null || value === undefined) return '-';
  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (valuesAreNotenpunkte && isPointsBasedGradeSystem(gs)) {
    const dec = opts?.notenpunkteDecimals;
    if (dec !== undefined && dec >= 0) {
      const g = typeof value === 'number' ? value : parseFloat(String(value).replace(',', '.'));
      if (Number.isNaN(g)) return '-';
      const clamped = Math.min(15, Math.max(0, g));
      return dec === 0 ? String(Math.round(clamped)) : clamped.toFixed(dec);
    }
    return formatGrade(value, gs, { inputScale: 'notenpunkte' });
  }
  return formatGrade(value, gradeSystem);
};

/** Schriftlich, Mündlich, Endnote (Exakt) in der Übersicht — NP mit 1 Dezimalstelle (points_half) bzw. 2 (points). */
export const formatOverviewCalculatedGrade = (value, gradeSystem = 'classic', valuesAreNotenpunkte = false) => {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (valuesAreNotenpunkte && gs === 'points_half') {
    return formatCalculatedGradeValue(value, gradeSystem, true, { notenpunkteDecimals: 1 });
  }
  if (valuesAreNotenpunkte && gs === 'points') {
    return formatCalculatedGradeValue(value, gradeSystem, true, { notenpunkteDecimals: 2 });
  }
  return formatCalculatedGradeValue(value, gradeSystem, valuesAreNotenpunkte);
};

/** Optionen für Farben/Anzeige bei Werten aus `calculateStudentGrades` im Punktesystem. */
export const calculatedGradeDisplayOpts = (valuesAreNotenpunkte, gradeSystem = 'classic') =>
  valuesAreNotenpunkte && isPointsBasedGradeSystem(gradeSystem)
    ? { inputScale: 'notenpunkte' }
    : undefined;

/** Gespeicherter Notenstring → Wert + opts für Zell-Färbung (Punktesystem: NP direkt). */
export function resolveStoredGradeForCellColor(raw, gradeSystem = 'classic') {
  const gs = normalizeCourseGradeSystem(gradeSystem);
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  if (isPointsBasedGradeSystem(gs)) {
    const np = storedGradeStringToNotenpunkte(raw, gs);
    return np === null ? null : { value: np, opts: { inputScale: 'notenpunkte' } };
  }
  const g = storedGradeStringToClassic(raw, gs);
  return g === null ? null : { value: g, opts: undefined };
}

/** Hintergrund + Textfarbe für Notenzellen (wie Übersicht). */
export function gradeCellColorsFromResolved(resolved, gradeSystem = 'classic') {
  if (!resolved) return { background: undefined, color: 'var(--foreground)' };
  const gs = normalizeCourseGradeSystem(gradeSystem);
  const { value, opts } = resolved;
  return {
    background: getGradeCellBackground(value, gs, opts) ?? undefined,
    color: isGradeWorseThan4(value, gs, opts)
      ? 'var(--danger)'
      : (getGradeTextColor(value, gs, opts) || 'var(--foreground)'),
  };
}
