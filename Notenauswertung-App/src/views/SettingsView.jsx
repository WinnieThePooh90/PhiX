import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Sparkles, CheckCircle } from 'lucide-react';
import { useData } from '../store/DataContext';
import { useDialog } from '../components/PhixDialog';
import {
  normalizeCourseGradeSystem,
  isPointsBasedGradeSystem,
  isHalfPointsGradeSystem,
  isSportSubject,
} from '../utils/calculator';
import { parseGradeFromClassCell } from '../utils/schoolRosterXlsxImport';
import { distinctClassSections, formatRosterClassLabel, parseClassSectionFromClassCell } from '../utils/schoolRosterClass';
import NotensystemHelpButton from '../components/NotensystemHelpButton';
import PhixCheckboxOption from '../components/PhixCheckboxOption';
import WeightingPercentHint from '../components/WeightingPercentHint';
import AdvancedWeightingSettings from '../components/AdvancedWeightingSettings';
import DeferredNumberInput from '../components/DeferredNumberInput';
import { showTestsInWeightingRatio, isTestsWeightComputed, resolveCourseWeighting, formatComputedTestsWeight, describeTestsPerKlausurWeighting, patchAdvancedWeightingToggle, resolveReferatModeToggle } from '../utils/courseWeightingOptions';
import { selectInputOnFocus } from '../utils/selectOnFocus';
import { findMissingCustomGradingKeysForReactivation, isCourseArchived } from '../utils/courseArchive';
import { getSubjectPresets, fetchSubjectPresets, applySubjectPresetToConfig } from '../data/subjectPresets';

const ROSTER_GRADES = [5, 6, 7, 8, 9, 10, 11, 12, 13];

function rosterStudentKey(firstName, lastName) {
  return `${String(firstName ?? '').trim().toLowerCase()}|${String(lastName ?? '').trim().toLowerCase()}`;
}

export default function SettingsView() {
  const {
    config,
    setConfig,
    students,
    addStudent,
    removeStudent,
    clearCourseStudents,
    deleteCourse,
    archiveCourse,
    reactivateCourse,
    courseArchived,
    migrateGradingSystem,
    exams,
    updateExam,
    orals,
    updateOral,
    tests,
    updateTest,
    projects,
    updateProject,
    gfsEntries,
    updateGfsEntry,
    schoolRosterYears,
    activeSchoolRosterYearId,
    setActiveSchoolRosterYearId,
    schoolRosterStudents,
  } = useData();
  const { showConfirm, showAlert } = useDialog();
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [pasteAdding, setPasteAdding] = useState(false);
  /** `null` = alle Klassenstufen (5–13), sonst nur diese Stufe */
  const [rosterGradeFilter, setRosterGradeFilter] = useState(10);
  /** leer = alle Teilklassen der gewählten Stufe */
  const [rosterSectionFilter, setRosterSectionFilter] = useState('');
  const [rosterTransferSearch, setRosterTransferSearch] = useState('');
  /** Gemeinsamer Bereich: manuelles Anlegen + Übernahme aus Schülerverwaltung */
  const [addStudentsPanelOpen, setAddStudentsPanelOpen] = useState(false);
  const [addingRosterId, setAddingRosterId] = useState(null);
  const [addingAllRoster, setAddingAllRoster] = useState(false);
  const [clearingCourseStudents, setClearingCourseStudents] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [archivingCourse, setArchivingCourse] = useState(false);
  const [reactivatingCourse, setReactivatingCourse] = useState(false);
  const [availablePresets, setAvailablePresets] = useState(() => getSubjectPresets());
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [presetNotice, setPresetNotice] = useState(null);
  const presetsWrapRef = useRef(null);

  useEffect(() => {
    void fetchSubjectPresets().then((list) => {
      if (Array.isArray(list) && list.length > 0) setAvailablePresets(list);
    });
    const onPresetsChanged = (e) => {
      if (Array.isArray(e.detail)) setAvailablePresets(e.detail);
      else setAvailablePresets(getSubjectPresets());
    };
    window.addEventListener('phix-presets-changed', onPresetsChanged);
    return () => window.removeEventListener('phix-presets-changed', onPresetsChanged);
  }, []);

  useEffect(() => {
    if (!presetsOpen) return;
    const handleClickOutside = (e) => {
      if (presetsWrapRef.current && !presetsWrapRef.current.contains(e.target)) {
        setPresetsOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setPresetsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [presetsOpen]);

  useEffect(() => {
    if (!presetNotice) return;
    const t = setTimeout(() => setPresetNotice(null), 5000);
    return () => clearTimeout(t);
  }, [presetNotice]);

  const handleApplyPreset = async (preset) => {
    setPresetsOpen(false);
    if (!preset?.values) return;

    if (config?.kursstufe === true && preset.values.kursstufe === false) {
      const prev = normalizeCourseGradeSystem(config?.gradeSystem);
      if (isPointsBasedGradeSystem(prev)) {
        const ok = await confirmGradeSystemChange();
        if (!ok) return;
        await migrateGradingSystem(prev, 'classic');
      }
    }

    setConfig((prev) => {
      const merged = applySubjectPresetToConfig(prev, preset);
      if (config?.kursstufe === true && preset.values.kursstufe === false) {
        merged.gradeSystem = 'classic';
      }
      return merged;
    });

    setPresetNotice(`Preset „${preset.name}“ wurde angewendet.`);
  };

  const classFieldForGrade = config?.className || config?.class;
  const parsedClassGrade = useMemo(() => parseGradeFromClassCell(classFieldForGrade), [classFieldForGrade]);
  const parsedClassSection = useMemo(
    () => parseClassSectionFromClassCell(classFieldForGrade),
    [classFieldForGrade],
  );
  const effectiveWeighting = useMemo(
    () => resolveCourseWeighting(config?.weighting, config, exams, tests),
    [config, exams, tests],
  );
  const testsWeightComputed = isTestsWeightComputed(config);
  const testsPerKlausurHint = describeTestsPerKlausurWeighting(config, exams, tests);

  useEffect(() => {
    if (parsedClassGrade != null) setRosterGradeFilter(parsedClassGrade);
  }, [parsedClassGrade, classFieldForGrade]);

  useEffect(() => {
    const courseYear = String(config?.year ?? '').trim();
    if (!courseYear || !schoolRosterYears.length) return;
    const match = schoolRosterYears.find((y) => y.label === courseYear);
    if (match) setActiveSchoolRosterYearId(match.id);
  }, [config?.year, config?.id, schoolRosterYears, setActiveSchoolRosterYearId]);

  const activeRosterYear = schoolRosterYears.find((y) => y.id === activeSchoolRosterYearId) ?? null;

  const rosterSectionFilterOptions = useMemo(
    () => distinctClassSections(schoolRosterStudents, { gradeLevel: rosterGradeFilter }),
    [schoolRosterStudents, rosterGradeFilter],
  );

  useEffect(() => {
    const sec = parsedClassSection ?? '';
    if (sec && rosterSectionFilterOptions.includes(sec)) {
      setRosterSectionFilter(sec);
    } else if (!sec) {
      setRosterSectionFilter('');
    }
  }, [parsedClassSection, classFieldForGrade, rosterSectionFilterOptions]);

  useEffect(() => {
    if (rosterSectionFilter && !rosterSectionFilterOptions.includes(rosterSectionFilter)) {
      setRosterSectionFilter('');
    }
  }, [rosterSectionFilter, rosterSectionFilterOptions]);

  const rosterCandidates = useMemo(() => {
    const inCourse = new Set(students.map((s) => rosterStudentKey(s.firstName, s.lastName)));
    let rows = [...(schoolRosterStudents || [])]
      .filter((r) => rosterGradeFilter === null || r.gradeLevel === rosterGradeFilter)
      .filter((r) => !rosterSectionFilter || String(r.classSection ?? '').toLowerCase() === rosterSectionFilter)
      .filter((r) => !inCourse.has(rosterStudentKey(r.firstName, r.lastName)));
    const q = rosterTransferSearch.trim().toLowerCase();
    if (q) {
      const tokens = q.split(/\s+/).filter(Boolean);
      rows = rows.filter((r) => {
        const hay = `${formatRosterClassLabel(r.gradeLevel, r.classSection)} ${String(r.lastName ?? '')} ${String(r.firstName ?? '')}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      });
    }
    rows.sort((a, b) => {
      if (a.gradeLevel !== b.gradeLevel) return a.gradeLevel - b.gradeLevel;
      const secA = String(a.classSection ?? '');
      const secB = String(b.classSection ?? '');
      if (secA !== secB) return secA.localeCompare(secB, 'de', { sensitivity: 'base' });
      const ln = String(a.lastName || '').localeCompare(String(b.lastName || ''), 'de', { sensitivity: 'base' });
      if (ln !== 0) return ln;
      return String(a.firstName || '').localeCompare(String(b.firstName || ''), 'de', { sensitivity: 'base' });
    });
    return rows;
  }, [schoolRosterStudents, students, rosterGradeFilter, rosterSectionFilter, rosterTransferSearch]);

  const handleConfigChange = async (e) => {
    const { name, value } = e.target;
    if (name === 'subject' && config?.kursstufe === true && isSportSubject(value)) {
      const prev = normalizeCourseGradeSystem(config?.gradeSystem);
      if (prev !== 'points_half') {
        const ok = await confirmGradeSystemChange();
        if (ok) {
          await migrateGradingSystem(prev, 'points_half');
          setConfig((c) => ({ ...c, subject: value, gradeSystem: 'points_half' }));
          return;
        }
      }
    }
    setConfig(prev => ({ ...prev, [name]: value }));
  };

  const setWeightingField = (name, value) => {
    setConfig((prev) => ({
      ...prev,
      weighting: { ...prev.weighting, [name]: value },
    }));
  };

  const confirmGradeSystemChange = () => showConfirm(
    'Vorsicht! Bereits eingetragene Noten können durch das Umstellen des Notensystems wegen der Umrechnung verfälscht werden. Ein einfaches Beispiel: Eine 1 kann 15 Punkte bedeuten oder aber auch 14 Punkte. Überprüfe bitte nach dem Umstellen alle deine Noten nochmals sorgfältig.',
    { title: 'Notensystem ändern', confirmLabel: 'Bestätigen', cancelLabel: 'Abbrechen', danger: true },
  );

  const handleGradeSystemChange = async (e) => {
    const next = normalizeCourseGradeSystem(e.target.value);
    const prev = normalizeCourseGradeSystem(config?.gradeSystem);
    if (next === prev) return;
    const ok = await confirmGradeSystemChange();
    if (!ok) return;
    await migrateGradingSystem(prev, next);
    setConfig((c) => ({ ...c, gradeSystem: next }));
  };

  const handleKursstufeChange = async (checked) => {
    const prev = normalizeCourseGradeSystem(config?.gradeSystem);
    const targetPointsSystem = isSportSubject(config?.subject) ? 'points_half' : 'points';
    const gradeSystemWillChange = (checked && prev !== targetPointsSystem) || (!checked && isPointsBasedGradeSystem(prev));
    if (gradeSystemWillChange) {
      const ok = await confirmGradeSystemChange();
      if (!ok) return;
    }
    if (checked && prev !== targetPointsSystem) {
      await migrateGradingSystem(prev, targetPointsSystem);
    }
    if (checked) {
      // Kursstufe = nur ein Schul-/Halbjahr: Alle bestehenden Einträge auf HJ1 setzen
      // (damit die Übersicht auch bei älteren Kursdaten konsistent bleibt).
      for (const id of Object.keys(exams || {})) {
        const e = exams?.[id];
        if (e?.halbjahr !== '1') updateExam(id, 'halbjahr', '1');
      }
      for (const id of Object.keys(orals || {})) {
        const o = orals?.[id];
        if (o?.halbjahr !== '1') updateOral(id, 'halbjahr', '1');
      }
      for (const id of Object.keys(tests || {})) {
        const t = tests?.[id];
        if (t?.halbjahr !== '1') updateTest(id, 'halbjahr', '1');
      }
      for (const id of Object.keys(projects || {})) {
        const p = projects?.[id];
        if (p?.halbjahr !== '1') updateProject(id, 'halbjahr', '1');
      }
      for (const row of Array.isArray(gfsEntries) ? gfsEntries : []) {
        if (row?.halbjahr !== '1') updateGfsEntry(row.id, 'halbjahr', '1');
      }
    }
    if (!checked && isPointsBasedGradeSystem(prev)) {
      await migrateGradingSystem(prev, 'classic');
    }
    setConfig((c) => ({
      ...c,
      kursstufe: checked,
      ...(checked ? { gradeSystem: targetPointsSystem } : { gradeSystem: 'classic' }),
    }));
  };

  const handleAddStudent = (e) => {
    e.preventDefault();
    if (!newFirstName.trim() || !newLastName.trim()) return;
    addStudent({ firstName: newFirstName, lastName: newLastName });
    setNewFirstName('');
    setNewLastName('');
  };

  const handleAddTestStudent = () => {
    const nextNum = students.length + 1;
    addStudent({ firstName: `Test ${nextNum}`, lastName: `${nextNum}` });
  };

  const handleAddFromRoster = async (row) => {
    setAddingRosterId(row.id);
    try {
      await addStudent({ firstName: row.firstName, lastName: row.lastName });
    } finally {
      setAddingRosterId(null);
    }
  };

  const handleRemoveStudent = async (student) => {
    const ok = await showConfirm(
      'Schüler wirklich löschen? Damit werden auch alle Noten und Notizen gelöscht.',
      { title: 'Schüler löschen', confirmLabel: 'Löschen', cancelLabel: 'Abbrechen', danger: true },
    );
    if (!ok) return;
    await removeStudent(student.id);
  };

  const handleClearCourseStudents = async () => {
    const n = students.length;
    if (n === 0) return;
    const label = `"${config.subject}" (${config.className || config.class || ''})`.trim();
    const ok = await showConfirm(
      `Alle ${n} Sch\u00FCler aus der Kursliste f\u00FCr ${label} entfernen?\n\nDas Fach bleibt bestehen; nur die Teilnehmerliste wird geleert.`,
      { title: 'Kursliste leeren', danger: true },
    );
    if (!ok) return;
    setClearingCourseStudents(true);
    try {
      await clearCourseStudents();
      setDeleteModalOpen(false);
    } catch (err) {
      console.error(err);
      await showAlert(`Leeren fehlgeschlagen: ${err?.message || String(err)}`, { title: 'Fehler' });
    } finally {
      setClearingCourseStudents(false);
    }
  };

  const handleAddAllRosterCandidates = async () => {
    if (!rosterCandidates.length) return;
    let ok = true;
    if (rosterCandidates.length > 8) {
      ok = await showConfirm(
        `${rosterCandidates.length} Sch\u00FCler aus der Sch\u00FClerverwaltung in diesen Kurs \u00FCbernehmen?`,
        { title: 'Sch\u00FCler \u00FCbernehmen' },
      );
    }
    if (!ok) return;
    setAddingAllRoster(true);
    try {
      const keys = new Set(students.map((s) => rosterStudentKey(s.firstName, s.lastName)));
      for (const row of rosterCandidates) {
        const k = rosterStudentKey(row.firstName, row.lastName);
        if (keys.has(k)) continue;
        keys.add(k);
        await addStudent({ firstName: row.firstName, lastName: row.lastName });
      }
    } finally {
      setAddingAllRoster(false);
    }
  };

  const handleArchiveCourse = async () => {
    const ok = await showConfirm(
      `Das Fach „${config.subject} (${config.className || config.class})“ archivieren?\n\nDanach sind keine Änderungen mehr möglich (Noten, Klausuren, Schüler, Einstellungen). Die Daten bleiben zur Ansicht erhalten.`,
      { title: 'Fach archivieren', confirmLabel: 'Archivieren' },
    );
    if (!ok) return;
    setArchivingCourse(true);
    try {
      const success = await archiveCourse(config.id);
      if (!success) {
        await showAlert('Archivieren fehlgeschlagen. Bitte erneut versuchen.', { title: 'Fehler' });
      }
    } finally {
      setArchivingCourse(false);
    }
  };

  const handleReactivateCourse = async () => {
    const missingKeyIds = findMissingCustomGradingKeysForReactivation(config, exams, tests, projects);
    const orphanWarning =
      missingKeyIds.length > 0
        ? '\n\nAchtung, fehlende Notenschlüssel! Bei Reaktivieren werden andere Notenschlüssel genutzt und die Noten geändert! Reaktivierung wird daher nicht empfohlen.'
        : '';
    const ok = await showConfirm(
      `Das Fach „${config.subject} (${config.className || config.class})“ reaktivieren?${orphanWarning}\n\nDanach können Noten und Einstellungen wieder bearbeitet werden.`,
      { title: 'Fach reaktivieren', confirmLabel: 'Reaktivieren' },
    );
    if (!ok) return;
    setReactivatingCourse(true);
    try {
      const success = await reactivateCourse(config.id);
      if (!success) {
        await showAlert('Reaktivieren fehlgeschlagen. Bitte erneut versuchen.', { title: 'Fehler' });
      }
    } finally {
      setReactivatingCourse(false);
    }
  };

  const handleDeleteCourse = async () => {
    const ok = await showConfirm(
      `M\u00F6chtest du das Fach "${config.subject} (${config.className || config.class})" wirklich komplett l\u00F6schen?\n\nAchtung: Alle zugeh\u00F6rigen Noten und Sch\u00FCler werden endg\u00FCltig entfernt!`,
      { title: 'Fach l\u00F6schen', danger: true },
    );
    if (!ok) return;
    setDeleteModalOpen(false);
    deleteCourse(config.id);
  };

  useEffect(() => {
    if (!deleteModalOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setDeleteModalOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [deleteModalOpen]);

  const handlePasteStudents = async () => {
    const lines = pasteText
      .split(/\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) return;
    const parsed = [];
    for (const line of lines) {
      const sep = line.indexOf(',');
      if (sep > 0) {
        const lastName = line.slice(0, sep).trim();
        const firstName = line.slice(sep + 1).trim();
        if (lastName && firstName) parsed.push({ firstName, lastName });
      } else {
        const parts = line.split(/\s+/);
        if (parts.length >= 2) {
          const lastName = parts[0];
          const firstName = parts.slice(1).join(' ');
          if (lastName && firstName) parsed.push({ firstName, lastName });
        }
      }
    }
    if (!parsed.length) {
      await showAlert('Keine g\u00FCltigen Eintr\u00E4ge erkannt. Bitte das Format \u201ENachname, Vorname\u201C verwenden (eine Zeile pro Sch\u00FCler).', { title: 'Kein Ergebnis' });
      return;
    }
    const ok = await showConfirm(
      `${parsed.length} Sch\u00FCler erkannt. In den Kurs \u00FCbernehmen?`,
      { title: 'Sch\u00FCler einf\u00FCgen' },
    );
    if (!ok) return;
    setPasteAdding(true);
    try {
      for (const s of parsed) {
        await addStudent(s);
      }
      setPasteText('');
    } finally {
      setPasteAdding(false);
    }
  };

  if (!config) {
    return null;
  }

  return (
    <div className="view-generic-scroll" style={{ width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
      {deleteModalOpen
        ? createPortal(
            <div
              className="oral-formula-modal-backdrop"
              role="presentation"
              onClick={() => setDeleteModalOpen(false)}
            >
              <div
                className="oral-formula-modal-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="settings-delete-modal-title"
                onClick={(e) => e.stopPropagation()}
                style={{ maxWidth: 'min(32rem, calc(100vw - 2rem))' }}
              >
                <div className="oral-formula-modal-header">
                  <h2 id="settings-delete-modal-title" style={{ margin: 0, fontSize: '1.05rem', color: 'var(--danger)' }}>
                    Löschen
                  </h2>
                  <button type="button" className="tab secondary" onClick={() => setDeleteModalOpen(false)}>
                    Schließen
                  </button>
                </div>
                <div className="oral-formula-modal-body" style={{ fontSize: '0.875rem', lineHeight: 1.55 }}>
                  <p className="text-muted" style={{ margin: '0 0 1rem' }}>
                    Aktionen, die Daten dieses Kurses dauerhaft entfernen oder die Teilnehmerliste leeren.
                  </p>
                  <p className="text-muted" style={{ margin: '0 0 0.5rem', fontSize: '0.8rem' }}>
                    Schülerliste leeren
                  </p>
                  <p style={{ margin: '0 0 0.75rem' }}>
                    Alle Schüler aus der Kursliste entfernen — das Fach bleibt bestehen.
                  </p>
                  <button
                    type="button"
                    className="danger"
                    disabled={students.length === 0 || clearingCourseStudents || courseArchived}
                    onClick={handleClearCourseStudents}
                  >
                    {clearingCourseStudents ? 'Leere…' : 'Liste leeren'}
                  </button>
                  <p
                    className="text-muted"
                    style={{ margin: '1.25rem 0 0.5rem', fontSize: '0.8rem', borderTop: '1px solid var(--border)', paddingTop: '1rem' }}
                  >
                    Gesamtes Fach löschen
                  </p>
                  <p style={{ margin: '0 0 0.75rem' }}>
                    Das Fach inklusive aller Schüler, Noten und Schlüssel unwiderruflich entfernen.
                  </p>
                  <button type="button" className="danger" onClick={handleDeleteCourse}>
                    Fach unwiderruflich löschen
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
      <div className="flex justify-between items-center mb-4 gap-3 flex-wrap">
        <h2 style={{ margin: 0 }}>Allgemeine Einstellungen</h2>
        <div className="flex gap-2 flex-wrap items-center">
          <div className="subject-presets-wrap" ref={presetsWrapRef}>
            <button
              type="button"
              className="tab secondary course-archived-allow subject-presets-btn"
              disabled={isCourseArchived(config)}
              onClick={() => setPresetsOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={presetsOpen}
              title="Fachpresets auswählen"
            >
              <Sparkles size={15} aria-hidden />
              <span>Fachpresets</span>
              <ChevronDown
                size={14}
                style={{
                  transform: presetsOpen ? 'rotate(180deg)' : 'none',
                  transition: 'transform 0.15s ease',
                }}
                aria-hidden
              />
            </button>
            {presetsOpen && (
              <div className="subject-presets-dropdown glass-panel" role="menu" aria-label="Fachpresets">
                <div className="subject-presets-header">
                  <span className="subject-presets-title">Fachpreset auswählen</span>
                  <span className="subject-presets-subtitle">
                    Wähle ein Fach, um Voreinstellungen für Wochenstunden, Gewichtung und Optionen zu laden.
                  </span>
                </div>
                <div className="subject-presets-list">
                  {availablePresets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className="subject-preset-item"
                      role="menuitem"
                      onClick={() => handleApplyPreset(preset)}
                    >
                      <div className="subject-preset-item-top">
                        <strong className="subject-preset-item-name">{preset.name}</strong>
                        {preset.badge && <span className="subject-preset-item-badge">{preset.badge}</span>}
                      </div>
                      {preset.details && <span className="subject-preset-item-desc">{preset.details}</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          {!isCourseArchived(config) ? (
            <button
              type="button"
              className="success course-archived-allow"
              disabled={archivingCourse}
              onClick={handleArchiveCourse}
            >
              {archivingCourse ? 'Archiviere…' : 'Archivieren'}
            </button>
          ) : (
            <button
              type="button"
              className="success course-archived-allow"
              disabled={reactivatingCourse}
              onClick={handleReactivateCourse}
            >
              {reactivatingCourse ? 'Reaktiviere…' : 'Reaktivieren'}
            </button>
          )}
          <button type="button" className="danger" onClick={() => setDeleteModalOpen(true)}>
            Löschen
          </button>
        </div>
      </div>

      {presetNotice && (
        <div className="preset-applied-banner flex items-center justify-between" role="status">
          <div className="flex items-center gap-2">
            <CheckCircle size={16} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden />
            <span>{presetNotice}</span>
          </div>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => setPresetNotice(null)}
            style={{ padding: '0.15rem 0.4rem', fontSize: '0.8rem', cursor: 'pointer', background: 'transparent', border: 'none' }}
            aria-label="Hinweis schließen"
          >
            ✕
          </button>
        </div>
      )}

      {isCourseArchived(config) ? (
        <p className="course-archived-settings-hint text-muted mb-6" role="status">
          Dieses Fach ist archiviert. Alle Einträge sind schreibgeschützt; Einstellungen können nicht mehr geändert werden. Über „Reaktivieren“ kann das Fach wieder bearbeitet werden.
        </p>
      ) : null}

      <div
        className={isCourseArchived(config) ? 'course-archived-settings-body' : undefined}
        style={{
          width: '100%',
          maxWidth: '100%',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: '2.25rem',
        }}
      >
        <section aria-labelledby="settings-class-data-heading">
              <h3 id="settings-class-data-heading" className="mb-2">
                Klassen & Fachdaten
              </h3>
              <div className="course-class-data-grid">
                <div className="course-meta-field">
                  <label className="text-muted course-meta-label" htmlFor="settings-course-year">
                    Schuljahr
                  </label>
                  <input
                    id="settings-course-year"
                    name="year"
                    value={config.year}
                    onChange={handleConfigChange}
                    onFocus={selectInputOnFocus}
                    className="course-meta-input w-full"
                  />
                </div>
                <div className="course-meta-field">
                  <label className="text-muted course-meta-label" htmlFor="settings-course-class">
                    Klasse
                  </label>
                  <div className="course-meta-class-kursstufe-row">
                    <input
                      id="settings-course-class"
                      name="className"
                      value={config.className || config.class}
                      onChange={handleConfigChange}
                      onFocus={selectInputOnFocus}
                      className="course-meta-input course-meta-input--class"
                    />
                    <PhixCheckboxOption
                      checked={config.kursstufe === true}
                      onChange={(e) => handleKursstufeChange(e.target.checked)}
                      className="course-meta-kursstufe-checkbox"
                    >
                      Kursstufe
                    </PhixCheckboxOption>
                  </div>
                </div>
                <div className="course-meta-field">
                  <label className="text-muted course-meta-label" htmlFor="settings-course-subject">
                    Fach
                  </label>
                  <input
                    id="settings-course-subject"
                    name="subject"
                    value={config.subject}
                    onChange={handleConfigChange}
                    onFocus={selectInputOnFocus}
                    className="w-full"
                  />
                </div>
                <div className="course-meta-field">
                  <label className="text-muted course-meta-label" htmlFor="settings-course-hours">
                    Wochenstunden
                  </label>
                  <DeferredNumberInput
                    id="settings-course-hours"
                    integer
                    min={1}
                    defaultValue={4}
                    value={config.hours}
                    onChange={(v) => setConfig((prev) => ({ ...prev, hours: v }))}
                    onFocus={selectInputOnFocus}
                    className="w-full"
                  />
                </div>
              </div>
            </section>

            <section aria-labelledby="settings-weight-heading">
              <h3 id="settings-weight-heading" className="mb-2">
                Gewichtung
              </h3>
              <p className="text-muted" style={{ fontSize: '0.875rem', marginBottom: '1rem' }}>
                Gib hier die Gewichtung der Noten im Verhältnis an, z. B. 3:1 oder 75:25 oder 3:2:1 oder 75:33:17.
              </p>
              {showTestsInWeightingRatio(config) ? (
                <div className="weighting-ratio-grid mt-4">
                  <label className="text-muted" style={{ display: 'block' }}>Schriftlich</label>
                  <span className="weighting-ratio-grid__sep-slot" aria-hidden />
                  <label className="text-muted" style={{ display: 'block' }}>Mündlich</label>
                  <span className="weighting-ratio-grid__sep-slot" aria-hidden />
                  <label className="text-muted" style={{ display: 'block' }}>Tests</label>
                  <DeferredNumberInput name="written" value={config.weighting.written} defaultValue={0} min={0} onChange={(v) => setWeightingField('written', v)} onFocus={selectInputOnFocus} className="w-full" />
                  <span className="weighting-ratio-grid__colon" aria-hidden>
                    :
                  </span>
                  <DeferredNumberInput name="oral" value={config.weighting.oral} defaultValue={0} min={0} onChange={(v) => setWeightingField('oral', v)} onFocus={selectInputOnFocus} className="w-full" />
                  <span className="weighting-ratio-grid__colon" aria-hidden>
                    :
                  </span>
                  <DeferredNumberInput name="tests" value={testsWeightComputed ? formatComputedTestsWeight(effectiveWeighting?.tests) : config.weighting.tests} defaultValue={0} min={0} onChange={(v) => setWeightingField('tests', v)} onFocus={selectInputOnFocus} className={`w-full${testsWeightComputed ? ' weighting-ratio-grid__tests-computed' : ''}`} readOnly={testsWeightComputed} disabled={testsWeightComputed} />
                </div>
              ) : (
                <div
                  className="weighting-ratio-grid mt-4"
                  style={{ gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)' }}
                >
                  <label className="text-muted" style={{ display: 'block' }}>Schriftlich</label>
                  <span className="weighting-ratio-grid__sep-slot" aria-hidden />
                  <label className="text-muted" style={{ display: 'block' }}>Mündlich</label>
                  <DeferredNumberInput name="written" value={config.weighting.written} defaultValue={0} min={0} onChange={(v) => setWeightingField('written', v)} onFocus={selectInputOnFocus} className="w-full" />
                  <span className="weighting-ratio-grid__colon" aria-hidden>
                    :
                  </span>
                  <DeferredNumberInput name="oral" value={config.weighting.oral} defaultValue={0} min={0} onChange={(v) => setWeightingField('oral', v)} onFocus={selectInputOnFocus} className="w-full" />
                </div>
              )}
              <WeightingPercentHint
                weighting={effectiveWeighting}
                showTestsColumn={showTestsInWeightingRatio(config)}
                testsWeightAuto={testsWeightComputed}
              />
              {testsPerKlausurHint ? (
                <p className="settings-advanced-weighting-hint text-muted" role="note">
                  {testsPerKlausurHint}
                </p>
              ) : null}
              <AdvancedWeightingSettings
                advancedEnabled={config.advancedWeightingEnabled === true}
                onAdvancedEnabledChange={(checked) => setConfig((c) => ({ ...c, ...patchAdvancedWeightingToggle(checked, c) }))}
                testsAsHalfExam={config.testsAsHalfExam === true}
                onTestsAsHalfExamChange={(checked) => setConfig((c) => ({
                  ...c,
                  testsAsHalfExam: checked,
                  testsAsOral: checked ? false : c.testsAsOral,
                  testsPerKlausurEnabled: checked ? false : c.testsPerKlausurEnabled,
                }))}
                testsAsOral={config.testsAsOral === true}
                onTestsAsOralChange={(checked) => setConfig((c) => ({
                  ...c,
                  testsAsOral: checked,
                  testsAsHalfExam: checked ? false : c.testsAsHalfExam,
                  testsPerKlausurEnabled: checked ? false : c.testsPerKlausurEnabled,
                }))}
                testsPerKlausurEnabled={config.testsPerKlausurEnabled === true}
                onTestsPerKlausurEnabledChange={(checked) => setConfig((c) => ({
                  ...c,
                  testsPerKlausurEnabled: checked,
                  testsAsHalfExam: checked ? false : c.testsAsHalfExam,
                  testsAsOral: checked ? false : c.testsAsOral,
                  testsPerKlausur: c.testsPerKlausur > 0 ? c.testsPerKlausur : 10,
                }))}
                testsPerKlausur={config.testsPerKlausur ?? 10}
                onTestsPerKlausurChange={(v) => {
                  setConfig((c) => ({
                    ...c,
                    testsPerKlausur: v,
                  }));
                }}
                testsWritten={config.testsWritten !== false}
                referateAccepted={config.referateAccepted === true}
                referatAsExam={config.referatAsExam === true}
                referatAsOral={config.referatAsOral === true}
                referatWrittenPercentEnabled={config.referatWrittenPercentEnabled === true}
                referatWrittenPercent={config.referatWrittenPercent ?? 100}
                onReferatWrittenPercentChange={(v) => {
                  setConfig((c) => ({ ...c, referatWrittenPercent: v }));
                }}
                referatOralPercentEnabled={config.referatOralPercentEnabled === true}
                referatOralPercent={config.referatOralPercent ?? 100}
                onReferatOralPercentChange={(v) => {
                  setConfig((c) => ({ ...c, referatOralPercent: v }));
                }}
                referatFinalPercentEnabled={config.referatFinalPercentEnabled === true}
                referatFinalPercent={config.referatFinalPercent ?? 100}
                onReferatFinalPercentChange={(v) => {
                  setConfig((c) => ({ ...c, referatFinalPercent: v }));
                }}
                onReferatModeChange={(mode, checked) => setConfig((c) => ({
                  ...c,
                  ...resolveReferatModeToggle(mode, checked, c),
                }))}
              />
            </section>

            <section aria-labelledby="settings-course-options-heading">
              <h3 id="settings-course-options-heading" className="mb-2">
                Facheinstellungen
              </h3>
              <div
                className="flex flex-wrap items-center gap-2 text-muted"
                style={{ marginBottom: '0.25rem' }}
              >
                <span>Notensystem</span>
                <NotensystemHelpButton />
              </div>
              <div className="flex flex-wrap items-center gap-2" style={{ width: '100%' }}>
                <select
                  value={config.gradeSystem ?? 'classic'}
                  onChange={handleGradeSystemChange}
                  style={{
                    flex: '1 1 14rem',
                    minWidth: 0,
                    width: '100%',
                    maxWidth: '100%',
                    padding: '0.45rem 0.5rem',
                  }}
                >
                  <option value="classic">Klassisches Notensystem</option>
                  <option value="points">Punktesystem</option>
                  <option value="points_half">Punktesystem in 0,5er Schritten</option>
                </select>
              </div>
              <div className="settings-course-check-options">
                <PhixCheckboxOption
                  checked={config.testsWritten !== false}
                  onChange={(e) => setConfig((c) => ({ ...c, testsWritten: e.target.checked }))}
                >
                  Tests werden geschrieben
                </PhixCheckboxOption>
                <PhixCheckboxOption
                  checked={config.gfsAccepted !== false}
                  onChange={(e) => setConfig((c) => ({ ...c, gfsAccepted: e.target.checked }))}
                >
                  GFS werden angenommen
                </PhixCheckboxOption>
                <PhixCheckboxOption
                  checked={config.projectsAccepted === true}
                  onChange={(e) => setConfig((c) => ({ ...c, projectsAccepted: e.target.checked }))}
                >
                  Projekte werden durchgeführt
                </PhixCheckboxOption>
                <PhixCheckboxOption
                  checked={config.referateAccepted === true}
                  onChange={(e) => setConfig((c) => ({
                    ...c,
                    referateAccepted: e.target.checked,
                    referatAsExam: false,
                    referatAsOral: e.target.checked ? true : false,
                    referatWrittenPercentEnabled: false,
                    referatOralPercentEnabled: false,
                    referatFinalPercentEnabled: false,
                  }))}
                >
                  Referate werden gehalten
                </PhixCheckboxOption>
                <PhixCheckboxOption
                  checked={config.klassenlehrerEnabled === true}
                  onChange={(e) => setConfig((c) => ({ ...c, klassenlehrerEnabled: e.target.checked }))}
                >
                  Klassenlehrer
                </PhixCheckboxOption>
                <PhixCheckboxOption
                  checked={config.albumEnabled === true}
                  onChange={(e) => setConfig((c) => ({ ...c, albumEnabled: e.target.checked }))}
                >
                  Album erstellen
                </PhixCheckboxOption>
              </div>
            </section>
          </div>

          <section
            aria-labelledby="settings-student-list-heading"
            style={{
              marginTop: '2.75rem',
              paddingTop: '0.25rem',
              borderTop: '1px solid var(--border)',
            }}
          >
          <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
            <h2 id="settings-student-list-heading" style={{ margin: 0 }}>
              Schülerliste ({students.length})
            </h2>
            {!courseArchived ? (
              <button
                type="button"
                className="danger"
                disabled={students.length === 0 || clearingCourseStudents}
                onClick={handleClearCourseStudents}
              >
                {clearingCourseStudents ? 'Leere…' : 'Liste leeren'}
              </button>
            ) : null}
          </div>

          {!addStudentsPanelOpen ? (
            <div className="mb-6" style={{ width: '100%' }}>
              <button
                type="button"
                className="tab secondary"
                onClick={() => setAddStudentsPanelOpen(true)}
                style={{
                  width: '100%',
                  justifyContent: 'center',
                  fontWeight: 600,
                  padding: '0.75rem 1rem',
                  boxSizing: 'border-box',
                }}
                aria-expanded={false}
                aria-controls="add-students-panel"
              >
                Schüler hinzufügen
              </button>
            </div>
          ) : (
          <div
            id="add-students-panel"
            className="glass-panel mb-6"
            style={{ width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}
          >
            <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
              <h3 style={{ fontSize: '1.05rem', margin: 0 }}>Schüler hinzufügen</h3>
              <button
                type="button"
                className="tab secondary"
                onClick={() => setAddStudentsPanelOpen(false)}
                aria-expanded={true}
                aria-controls="add-students-panel"
              >
                Einklappen
              </button>
            </div>

            <h4 className="text-muted" style={{ fontSize: '0.95rem', margin: '0 0 0.75rem', fontWeight: 600 }}>
              Manuell
            </h4>
            <form onSubmit={handleAddStudent} className="flex flex-wrap gap-4 mb-6" style={{ alignItems: 'flex-end' }}>
              <div>
                <label className="text-muted" style={{ display: 'block', marginBottom: '0.25rem' }}>Vorname</label>
                <input value={newFirstName} onChange={(e) => setNewFirstName(e.target.value)} placeholder="Max..." />
              </div>
              <div>
                <label className="text-muted" style={{ display: 'block', marginBottom: '0.25rem' }}>Nachname</label>
                <input value={newLastName} onChange={(e) => setNewLastName(e.target.value)} placeholder="Mustermann..." />
              </div>
              <button type="submit">In Kurs übernehmen</button>
              <button type="button" className="secondary" onClick={handleAddTestStudent}>
                Testschüler
              </button>
            </form>

            <div
              style={{
                borderTop: '1px solid var(--border)',
                paddingTop: '1.25rem',
                marginTop: '0.25rem',
              }}
            >
              <h4 className="text-muted" style={{ fontSize: '0.95rem', margin: '0 0 0.75rem', fontWeight: 600 }}>
                Per Copy &amp; Paste
              </h4>
              <p className="text-muted" style={{ fontSize: '0.875rem', marginBottom: '0.75rem' }}>
                Eine Liste einfügen (eine Zeile pro Schüler, Format: <strong>Nachname, Vorname</strong> oder ohne Komma: <strong>Nachname Vorname</strong>).
              </p>
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={"Mustermann, Max\nMusterfrau, Erika\nBeispiel, Tim"}
                rows={5}
                style={{
                  width: '100%',
                  maxWidth: '400px',
                  fontFamily: 'inherit',
                  fontSize: '0.875rem',
                  resize: 'vertical',
                  marginBottom: '0.75rem',
                }}
                disabled={pasteAdding}
              />
              <div>
                <button
                  type="button"
                  className="tab active"
                  onClick={handlePasteStudents}
                  disabled={pasteAdding || !pasteText.trim()}
                >
                  {pasteAdding ? 'Wird hinzugefügt…' : 'Liste übernehmen'}
                </button>
              </div>
            </div>

            <div
              style={{
                borderTop: '1px solid var(--border)',
                paddingTop: '1.25rem',
                marginTop: '1.25rem',
              }}
            >
              <h4 style={{ fontSize: '1.05rem', margin: '0 0 0.75rem' }}>Aus Schülerverwaltung</h4>
            <p className="text-muted" style={{ fontSize: '0.875rem', marginBottom: '1rem' }}>
              Schüler aus der schulweiten Liste (Programm → Schülerverwaltung) in diesen Kurs übernehmen. Zuerst das{' '}
              <strong>Schuljahr</strong> wählen, dann optional eine <strong>Klassenstufe</strong> oder <strong>Alle Stufen</strong>.
              Über die <strong>Suche</strong> kannst du die Liste einschränken (Nachname, Vorname oder Ziffer der Stufe). Bereits im Kurs
              vorhandene Namen werden ausgeblendet.
              {parsedClassGrade != null ? (
                <>
                  {' '}
                  Die Stufe <strong>{parsedClassGrade}</strong>
                  {parsedClassSection ? (
                    <>
                      {' '}
                      und Teilklasse <strong>{parsedClassSection}</strong>
                    </>
                  ) : null}{' '}
                  wurden aus dem Klassenfeld „{String(classFieldForGrade || '').trim() || '—'}“ erkannt und als Filter voreingestellt.
                </>
              ) : (
                <>
                  {' '}
                  Aus dem Klassenfeld ließ sich keine Stufe 5–13 ableiten; bitte die Stufe manuell wählen oder „Alle Stufen“ nutzen.
                </>
              )}
            </p>
            <div className="flex flex-wrap gap-3 mb-4 settings-roster-transfer-row">
              <div>
                <label className="text-muted" style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.8rem' }}>
                  Schuljahr
                </label>
                <select
                  value={activeSchoolRosterYearId ?? ''}
                  onChange={(e) => setActiveSchoolRosterYearId(Number(e.target.value))}
                  style={{ minWidth: '10rem', width: 'auto' }}
                  disabled={addingAllRoster || !schoolRosterYears.length}
                  aria-label="Schuljahr der Schülerverwaltung"
                >
                  {!schoolRosterYears.length ? <option value="">— kein Schuljahr —</option> : null}
                  {schoolRosterYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-muted" style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.8rem' }}>
                  Klassenstufe filtern
                </label>
                <select
                  value={rosterGradeFilter === null ? 'all' : String(rosterGradeFilter)}
                  onChange={(e) => {
                    const v = e.target.value;
                    setRosterGradeFilter(v === 'all' ? null : Number(v));
                  }}
                  style={{ minWidth: '9rem', width: 'auto' }}
                  aria-label="Klassenstufe Schülerverwaltung"
                  disabled={addingAllRoster}
                >
                  <option value="all">Alle Stufen</option>
                  {ROSTER_GRADES.map((g) => (
                    <option key={g} value={String(g)}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-muted" style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.8rem' }}>
                  Teilklasse filtern
                </label>
                <select
                  value={rosterSectionFilter}
                  onChange={(e) => setRosterSectionFilter(e.target.value)}
                  style={{ minWidth: '5rem', width: 'auto' }}
                  aria-label="Teilklasse Schülerverwaltung"
                  disabled={addingAllRoster || rosterSectionFilterOptions.length === 0}
                >
                  <option value="">—</option>
                  {rosterSectionFilterOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ flex: '1 1 14rem', minWidth: '12rem', maxWidth: '100%' }}>
                <label className="text-muted" style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.8rem' }}>
                  Suche (optional)
                </label>
                <input
                  type="search"
                  className="w-full"
                  value={rosterTransferSearch}
                  onChange={(e) => setRosterTransferSearch(e.target.value)}
                  placeholder="Name oder Stufe eingrenzen…"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={addingAllRoster}
                  aria-label="Schülerverwaltung durchsuchen"
                />
              </div>
              <div className="school-roster-inline-actions">
                <span className="school-roster-inline-actions__label-spacer" aria-hidden="true">
                  &nbsp;
                </span>
                <button
                  type="button"
                  className="tab secondary school-roster-control-btn"
                  disabled={addingAllRoster || addingRosterId != null || rosterCandidates.length === 0}
                  onClick={handleAddAllRosterCandidates}
                >
                  {addingAllRoster ? 'Übernehme…' : `Alle ${rosterCandidates.length} übernehmen`}
                </button>
              </div>
            </div>
            {rosterCandidates.length === 0 ? (
              <p className="text-muted" style={{ margin: 0, fontSize: '0.875rem' }}>
                {!schoolRosterYears.length
                  ? 'In der Schülerverwaltung ist noch kein Schuljahr angelegt. Unter Programm → Schülerverwaltung zuerst ein Schuljahr (z. B. 2026/2027) anlegen.'
                  : !activeSchoolRosterYearId
                    ? 'Bitte ein Schuljahr auswählen.'
                    : !schoolRosterStudents?.length
                  ? `Im Schuljahr „${activeRosterYear?.label ?? '—'}“ sind noch keine Schüler. Unter Programm → Schülerverwaltung anlegen oder importieren.`
                  : rosterTransferSearch.trim()
                    ? 'Keine Treffer für diese Suche (mit aktuellem Stufenfilter; nur Schüler, die noch nicht im Kurs sind).'
                    : rosterGradeFilter === null
                      ? 'Keine weiteren Schüler aus der Verwaltung für „Alle Stufen“ — evtl. sind alle bereits im Kurs.'
                      : rosterSectionFilter
                        ? `Keine Schüler der Klasse ${rosterGradeFilter}${rosterSectionFilter} in der Verwaltung, die noch nicht im Kurs sind.`
                        : `Keine Schüler der Stufe ${rosterGradeFilter} in der Verwaltung, die noch nicht im Kurs sind.`}
              </p>
            ) : (
              <div className="table-container table-container--opaque-thead" style={{ margin: 0, maxHeight: 'min(22rem, 50vh)', overflow: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Nachname</th>
                      <th>Vorname</th>
                      <th className="text-center" style={{ width: '5rem' }}>
                        Klasse
                      </th>
                      <th className="text-right" style={{ width: '11rem' }}>
                        Aktion
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rosterCandidates.map((r) => (
                      <tr key={r.id}>
                        <td style={{ verticalAlign: 'middle' }}>
                          <span>{r.lastName}</span>
                          {r.isGlobal ? (
                            <span className="school-roster-badge school-roster-badge--global" title="Zentraler Stammschüler">Zentral</span>
                          ) : (
                            <span className="school-roster-badge school-roster-badge--private" title="Persönlicher Schüler (nur für dich)">Eigener Schüler</span>
                          )}
                        </td>
                        <td style={{ verticalAlign: 'middle' }}>{r.firstName}</td>
                        <td className="text-center" style={{ verticalAlign: 'middle' }}>{formatRosterClassLabel(r.gradeLevel, r.classSection)}</td>
                        <td className="text-right">
                          <button
                            type="button"
                            className="tab secondary"
                            disabled={addingRosterId != null || addingAllRoster}
                            onClick={() => handleAddFromRoster(r)}
                            title="Diesen Schüler einzeln in den Kurs übernehmen"
                          >
                            {addingRosterId === r.id ? '…' : 'Zum Kurs'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            </div>
          </div>
          )}

          <div
            className="table-container table-container--opaque-thead"
            style={{
              marginTop: '1.75rem',
              paddingTop: '1.25rem',
              borderTop: '1px solid var(--border)',
            }}
          >
            <table>
              <thead>
                <tr>
                  <th style={{ width: '50px' }}>#</th>
                  <th>Nachname</th>
                  <th>Vorname</th>
                  {!courseArchived ? <th className="text-right">Aktion</th> : null}
                </tr>
              </thead>
              <tbody>
                {students.map((s, idx) => (
                  <tr key={s.id}>
                    <td>{s.studentNumber ?? (idx + 1)}</td>
                    <td>{s.lastName}</td>
                    <td>{s.firstName}</td>
                    {!courseArchived ? (
                      <td className="text-right">
                        <button type="button" className="danger" onClick={() => handleRemoveStudent(s)}>Löschen</button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </section>
    </div>
  );
}
