import { authHeaders } from '../store/AuthContext';
import { apiFetch } from '../utils/apiBase';

export const SUBJECT_PRESETS_STORAGE_KEY = 'phix_subject_presets';

export const DEFAULT_SUBJECT_PRESETS = [
  {
    id: 'physik',
    name: 'Physik',
    badge: '2 WStd. · 2:1',
    details: '2 Wochenstunden · 2:1 (Schriftlich:Mündlich) · GFS angenommen',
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
      klassenlehrerEnabled: false,
      albumEnabled: false,
    },
  },
];

/**
 * Erstellt eine lesbare Zusammenfassung und ein Badge für ein Preset.
 */
export function buildPresetSummary(values) {
  if (!values) return { badge: '', details: '' };
  const hours = values.hours ? `${values.hours} WStd.` : '';
  const isTestsOn = values.testsWritten !== false;
  const written = values.weighting?.written ?? 2;
  const oral = values.weighting?.oral ?? 1;
  const tests = values.weighting?.tests ?? 1;
  const ratio = isTestsOn ? `${written}:${oral}:${tests}` : `${written}:${oral}`;

  const options = [];
  if (values.kursstufe) options.push('Kursstufe');
  if (values.gfsAccepted !== false) options.push('GFS');
  if (isTestsOn) options.push('Tests');
  if (values.projectsAccepted) options.push('Projekte');
  if (values.referateAccepted) options.push('Referate');

  const badge = [hours, ratio].filter(Boolean).join(' · ');
  const details = [
    hours ? `${values.hours} Wochenstunden` : null,
    `${ratio} (${isTestsOn ? 'Schr.:Mdl.:Tests' : 'Schriftlich:Mündlich'})`,
    options.length > 0 ? options.join(', ') : 'Keine Sonderoptionen',
  ].filter(Boolean).join(' · ');

  return { badge, details };
}

/**
 * Liest die Presets aus dem lokalen Speicher (oder Defaults).
 */
export function getSubjectPresets() {
  try {
    const raw = localStorage.getItem(SUBJECT_PRESETS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('[subjectPresets] Fehler beim Lesen aus localStorage:', err);
  }
  return DEFAULT_SUBJECT_PRESETS;
}

/**
 * Ruft die Presets vom Backend ab und aktualisiert den lokalen Cache.
 */
export async function fetchSubjectPresets() {
  try {
    const res = await apiFetch('/api/subject-presets', {
      headers: authHeaders(),
    });
    if (res && res.ok) {
      const list = await res.json();
      if (Array.isArray(list) && list.length > 0) {
        localStorage.setItem(SUBJECT_PRESETS_STORAGE_KEY, JSON.stringify(list));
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
 * Speichert die Presets lokal und im Backend (nur für Admins).
 */
export async function saveSubjectPresets(presets) {
  if (!Array.isArray(presets)) return;
  try {
    localStorage.setItem(SUBJECT_PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch (err) {
    console.warn('[subjectPresets] Fehler beim Schreiben in localStorage:', err);
  }
  window.dispatchEvent(new CustomEvent('phix-presets-changed', { detail: presets }));

  try {
    await apiFetch('/api/subject-presets', {
      method: 'PUT',
      headers: {
        ...authHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(presets),
    });
  } catch (err) {
    console.warn('[subjectPresets] Konnte Presets nicht im Backend speichern:', err);
  }
}

/**
 * Wendet ein Fachpreset auf ein bestehendes Config-Objekt an.
 * Behält courseId, year, className und sonstige Kursspezifika bei.
 */
export function applySubjectPresetToConfig(currentConfig, preset) {
  if (!preset?.values) return currentConfig;
  const currentWeighting = currentConfig?.weighting || { written: 2, oral: 1, tests: 1 };
  return {
    ...currentConfig,
    ...preset.values,
    weighting: {
      ...currentWeighting,
      ...preset.values.weighting,
    },
  };
}
