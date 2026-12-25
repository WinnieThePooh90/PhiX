import { authHeaders } from '../store/AuthContext';
import { apiFetch } from '../utils/apiBase';
import { normalizeCourseGradeSystem } from '../utils/calculator';
import {
  showTestsInWeightingRatio,
  usesTestsPerKlausurRatio,
  getTestsPerKlausurX,
  getReferatWrittenPercent,
  getReferatOralPercent,
  getReferatFinalPercent,
} from '../utils/courseWeightingOptions';

export const SUBJECT_PRESETS_STORAGE_KEY = 'phix_subject_presets';

export const DEFAULT_SUBJECT_PRESETS = [
  {
    id: 'physik',
    name: 'Physik',
    badge: '2 WStd. · 2:1',
    details: '2 Wochenstunden · 2:1 (Schriftlich:Mündlich) · GFS',
    values: {
      subject: 'Physik',
      kursstufe: false,
      hours: 2,
      gradeSystem: 'classic',
      weighting: {
        written: 2,
        oral: 1,
        tests: 1,
      },
      advancedWeightingEnabled: false,
      testsAsHalfExam: false,
      testsAsOral: false,
      testsPerKlausurEnabled: false,
      testsPerKlausur: 10,
      referatAsExam: false,
      referatAsOral: false,
      referatWrittenPercentEnabled: false,
      referatWrittenPercent: 100,
      referatOralPercentEnabled: false,
      referatOralPercent: 100,
      referatFinalPercentEnabled: false,
      referatFinalPercent: 100,
      testsWritten: false,
      gfsAccepted: true,
      projectsAccepted: false,
      referateAccepted: false,
    },
  },
];

function parseNonNegativeWeight(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(String(raw).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function clampInt(raw, min, max, fallback) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/**
 * Normalisiert die Werte eines Fachpresets (entfernt widersprüchliche/inaktive Flags
 * sowie kursspezifische Optionen wie klassenlehrerEnabled/albumEnabled).
 */
export function normalizePresetValues(rawValues) {
  const src = rawValues && typeof rawValues === 'object' ? rawValues : {};
  const kursstufe = src.kursstufe === true;
  let hours = null;
  if (src.hours !== undefined && src.hours !== null && String(src.hours).trim() !== '') {
    const rawHours = Number(String(src.hours).replace(',', '.'));
    if (Number.isFinite(rawHours) && rawHours >= 1) {
      hours = Math.min(20, Math.round(rawHours));
    }
  }
  const gradeSystem = normalizeCourseGradeSystem(src.gradeSystem ?? (kursstufe ? 'points' : 'classic'));

  const w = src.weighting && typeof src.weighting === 'object' ? src.weighting : {};
  const weighting = {
    written: parseNonNegativeWeight(w.written, 2),
    oral: parseNonNegativeWeight(w.oral, 1),
    tests: parseNonNegativeWeight(w.tests, 1),
  };

  const testsWritten = src.testsWritten !== false;
  const gfsAccepted = src.gfsAccepted !== false;
  const projectsAccepted = src.projectsAccepted === true;
  const referateAccepted = src.referateAccepted === true;
  const advancedWeightingEnabled = src.advancedWeightingEnabled === true;

  let testsAsHalfExam = false;
  let testsAsOral = false;
  let testsPerKlausurEnabled = false;
  const testsPerKlausur = clampInt(src.testsPerKlausur, 1, 99, 10);

  if (advancedWeightingEnabled && testsWritten) {
    if (src.testsAsHalfExam === true) testsAsHalfExam = true;
    else if (src.testsAsOral === true) testsAsOral = true;
    else if (src.testsPerKlausurEnabled === true) testsPerKlausurEnabled = true;
  }

  let referatAsExam = false;
  let referatAsOral = false;
  let referatWrittenPercentEnabled = false;
  let referatOralPercentEnabled = false;
  let referatFinalPercentEnabled = false;
  const referatWrittenPercent = clampInt(src.referatWrittenPercent, 0, 100, 100);
  const referatOralPercent = clampInt(src.referatOralPercent, 0, 100, 100);
  const referatFinalPercent = clampInt(src.referatFinalPercent, 0, 100, 100);

  if (referateAccepted) {
    if (!advancedWeightingEnabled) {
      referatAsOral = true;
    } else if (src.referatAsExam === true) {
      referatAsExam = true;
    } else if (src.referatWrittenPercentEnabled === true) {
      referatWrittenPercentEnabled = true;
    } else if (src.referatOralPercentEnabled === true) {
      referatOralPercentEnabled = true;
    } else if (src.referatFinalPercentEnabled === true) {
      referatFinalPercentEnabled = true;
    } else {
      referatAsOral = true;
    }
  }

  return {
    subject: String(src.subject ?? '').trim(),
    kursstufe,
    hours,
    gradeSystem,
    weighting,
    advancedWeightingEnabled,
    testsAsHalfExam,
    testsAsOral,
    testsPerKlausurEnabled,
    testsPerKlausur,
    referatAsExam,
    referatAsOral,
    referatWrittenPercentEnabled,
    referatWrittenPercent,
    referatOralPercentEnabled,
    referatOralPercent,
    referatFinalPercentEnabled,
    referatFinalPercent,
    testsWritten,
    gfsAccepted,
    projectsAccepted,
    referateAccepted,
  };
}

/**
 * Erzeugt vorbefüllte Preset-Werte aus einer bestehenden Kurs-Konfiguration (E5).
 */
export function buildPresetValuesFromCourse(config) {
  return normalizePresetValues(config);
}

/**
 * Liefert eine lesbare Liste aktiver erweiterter Gewichtungsregeln (Tests & Referate).
 */
export function describeAdvancedWeighting(values) {
  if (!values || values.advancedWeightingEnabled !== true) return [];
  const parts = [];
  if (values.testsWritten !== false) {
    if (values.testsAsHalfExam === true) parts.push('Tests = halbe Klausur');
    else if (values.testsAsOral === true) parts.push('Tests wie mündlich');
    else if (values.testsPerKlausurEnabled === true) {
      parts.push(`${getTestsPerKlausurX(values)} Tests = 1 Klausur`);
    }
  }
  if (values.referateAccepted === true) {
    if (values.referatAsExam === true) parts.push('Referat wie Klausur');
    else if (values.referatWrittenPercentEnabled === true) {
      parts.push(`Referat ${getReferatWrittenPercent(values)}% schriftlich`);
    } else if (values.referatOralPercentEnabled === true) {
      parts.push(`Referat ${getReferatOralPercent(values)}% mündlich`);
    } else if (values.referatFinalPercentEnabled === true) {
      parts.push(`Referat ${getReferatFinalPercent(values)}% Gesamtnote`);
    }
  }
  return parts;
}

/**
 * Erstellt eine lesbare Zusammenfassung und ein Badge für ein Preset.
 */
export function buildPresetSummary(values) {
  if (!values) return { badge: '', details: '' };
  const hours = values.hours ? `${values.hours} WStd.` : '';
  const testsWritten = values.testsWritten !== false;
  const testsPerKlausur = usesTestsPerKlausurRatio(values);
  const showTestsRatio = showTestsInWeightingRatio(values);

  const written = values.weighting?.written ?? 2;
  const oral = values.weighting?.oral ?? 1;
  const tests = values.weighting?.tests ?? 1;

  let ratio;
  let ratioDesc;
  if (testsPerKlausur) {
    const x = getTestsPerKlausurX(values);
    ratio = `${written}:${oral}`;
    ratioDesc = `${written}:${oral} (Schr.:Mdl., ${x} Tests = 1 Klausur)`;
  } else if (showTestsRatio) {
    ratio = `${written}:${oral}:${tests}`;
    ratioDesc = `${written}:${oral}:${tests} (Schr.:Mdl.:Tests)`;
  } else {
    ratio = `${written}:${oral}`;
    ratioDesc = `${written}:${oral} (Schriftlich:Mündlich)`;
  }

  const options = [];
  if (values.kursstufe === true) options.push('Kursstufe');
  if (values.gradeSystem === 'points_half') options.push('Punkte (0,5er)');
  else if (values.gradeSystem === 'points') options.push('Punktesystem');
  if (values.gfsAccepted !== false) options.push('GFS');
  if (testsWritten) options.push('Tests');
  if (values.projectsAccepted === true) options.push('Projekte');
  if (values.referateAccepted === true) options.push('Referate');

  const advParts = describeAdvancedWeighting(values);
  if (advParts.length > 0) {
    options.push(...advParts.filter((p) => !testsPerKlausur || !p.endsWith('= 1 Klausur')));
  }

  const badge = [
    values.kursstufe === true ? 'KS' : null,
    hours,
    ratio,
    values.gradeSystem === 'points_half' ? '0,5er NP' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const details = [
    hours ? `${values.hours} Wochenstunden` : null,
    ratioDesc,
    options.length > 0 ? options.join(', ') : 'Keine Sonderoptionen',
  ]
    .filter(Boolean)
    .join(' · ');

  return { badge, details };
}

/**
 * Erzeugt eine eindeutige Preset-ID.
 */
export function createPresetId() {
  return `preset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Liest die Presets aus dem lokalen Speicher (respektiert bewusst leeres Array `[]`).
 */
export function getSubjectPresets() {
  try {
    const raw = localStorage.getItem(SUBJECT_PRESETS_STORAGE_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('[subjectPresets] Fehler beim Lesen aus localStorage:', err);
  }
  return DEFAULT_SUBJECT_PRESETS;
}

/**
 * Ruft die Presets vom Backend ab und aktualisiert den lokalen Cache (respektiert `[]`).
 */
export async function fetchSubjectPresets() {
  try {
    const res = await apiFetch('/api/subject-presets', {
      headers: authHeaders(),
    });
    if (res && res.ok) {
      const list = await res.json();
      if (Array.isArray(list)) {
        try {
          localStorage.setItem(SUBJECT_PRESETS_STORAGE_KEY, JSON.stringify(list));
        } catch {
          /* ignore */
        }
        window.dispatchEvent(new CustomEvent('phix-presets-changed', { detail: list }));
        return list;
      }
    }
  } catch {
    // Bei Netzwerk-/Offlinefehler Fallback auf lokalen Cache
  }
  return getSubjectPresets();
}

/**
 * Speichert die Presets im Backend (nur für Admins) und aktualisiert Cache/Event erst nach Erfolg.
 * Wirft bei Fehlern eine Error-Instanz mit lesbarer Meldung.
 */
export async function saveSubjectPresets(presets) {
  if (!Array.isArray(presets)) {
    throw new Error('Presets müssen ein Array sein.');
  }

  const headers = authHeaders();
  headers.set('Content-Type', 'application/json');

  let res;
  try {
    res = await apiFetch('/api/subject-presets', {
      method: 'PUT',
      headers,
      body: JSON.stringify(presets),
    });
  } catch {
    throw new Error('Keine Verbindung zum Server. Änderungen wurden nicht gespeichert.');
  }

  if (!res || !res.ok) {
    const body = res ? await res.json().catch(() => ({})) : {};
    throw new Error(body?.error || 'Presets konnten nicht gespeichert werden.');
  }

  const saved = await res.json().catch(() => presets);
  const nextList = Array.isArray(saved) ? saved : presets;
  try {
    localStorage.setItem(SUBJECT_PRESETS_STORAGE_KEY, JSON.stringify(nextList));
  } catch (err) {
    console.warn('[subjectPresets] Fehler beim Schreiben in localStorage:', err);
  }
  window.dispatchEvent(new CustomEvent('phix-presets-changed', { detail: nextList }));
  return nextList;
}

/**
 * Wendet ein Fachpreset auf ein bestehendes Config-Objekt (oder NewCourse-State) an.
 * Behält courseId, year, className, klassenlehrerEnabled, albumEnabled, eigene Notenschlüssel etc. bei.
 * Ist das Fachfeld im Preset leer (Struktur-Preset, E1), bleibt der bisherige Fachname erhalten.
 */
export function applySubjectPresetToConfig(currentConfig, preset) {
  if (!preset?.values) return currentConfig;
  const normalized = normalizePresetValues(preset.values);
  const currentWeighting = currentConfig?.weighting || { written: 2, oral: 1, tests: 1 };

  const next = {
    ...currentConfig,
    ...normalized,
    subject: normalized.subject || currentConfig?.subject || '',
    hours: normalized.hours != null ? normalized.hours : currentConfig?.hours,
    weighting: {
      ...currentWeighting,
      ...normalized.weighting,
    },
    advancedWeightingStash: null,
  };

  // Kursspezifische Optionen nie überschreiben
  if (currentConfig && 'klassenlehrerEnabled' in currentConfig) {
    next.klassenlehrerEnabled = currentConfig.klassenlehrerEnabled;
  }
  if (currentConfig && 'albumEnabled' in currentConfig) {
    next.albumEnabled = currentConfig.albumEnabled;
  }

  return next;
}
