/**
 * Fachpresets für die Facheinstellungen in PhiX.
 * Ermöglicht schnelles Vorbelegen von Fachname, Wochenstunden, Gewichtung und fachspezifischen Optionen.
 */
export const SUBJECT_PRESETS = [
  {
    id: 'physik',
    name: 'Physik',
    badge: '2 WStd. · 2:1',
    details: '2 Wochenstunden · 2:1 (Schriftlich:Mündlich) · GFS angenommen',
    values: {
      subject: 'Physik',
      hours: 2,
      weighting: {
        written: 2,
        oral: 1,
      },
      gfsAccepted: true,
      testsWritten: false,
      projectsAccepted: false,
      referateAccepted: false,
      klassenlehrerEnabled: false,
      albumEnabled: false,
      kursstufe: false,
      advancedWeightingEnabled: false,
      testsAsHalfExam: false,
      testsAsOral: false,
      testsPerKlausurEnabled: false,
      referatAsExam: false,
      referatAsOral: false,
      referatWrittenPercentEnabled: false,
      referatOralPercentEnabled: false,
      referatFinalPercentEnabled: false,
    },
  },
];

/**
 * Wendet ein Fachpreset auf ein bestehendes Config-Objekt an.
 * Behält courseId, year, className und sonstige Kursspezifika bei.
 */
export function applySubjectPresetToConfig(currentConfig, presetId) {
  const preset = SUBJECT_PRESETS.find((p) => p.id === presetId);
  if (!preset) return currentConfig;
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
