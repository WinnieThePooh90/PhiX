import React, { useState, useEffect } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  Sliders,
  CheckCircle2,
  XCircle,
  Sparkles,
  Copy,
  ArrowUp,
  ArrowDown,
  ArrowDownAZ,
} from 'lucide-react';
import {
  getSubjectPresets,
  fetchSubjectPresets,
  saveSubjectPresets,
  DEFAULT_SUBJECT_PRESETS,
  describeAdvancedWeighting,
  buildPresetSummary,
  createPresetId,
} from '../data/subjectPresets';
import {
  showTestsInWeightingRatio,
  usesTestsPerKlausurRatio,
  getTestsPerKlausurX,
} from '../utils/courseWeightingOptions';
import PresetEditModal from '../components/PresetEditModal';
import { useDialog } from '../components/PhixDialog';

export default function PresetsView() {
  const [presets, setPresets] = useState(() => getSubjectPresets());
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState(null);
  const [busy, setBusy] = useState(false);
  const { showConfirm, showAlert } = useDialog();

  useEffect(() => {
    void fetchSubjectPresets().then((list) => {
      if (Array.isArray(list)) setPresets(list);
    });

    const onPresetsChanged = (e) => {
      if (Array.isArray(e.detail)) {
        setPresets(e.detail);
      } else {
        setPresets(getSubjectPresets());
      }
    };

    window.addEventListener('phix-presets-changed', onPresetsChanged);
    return () => window.removeEventListener('phix-presets-changed', onPresetsChanged);
  }, []);

  const persistPresets = async (next) => {
    setBusy(true);
    try {
      const saved = await saveSubjectPresets(next);
      setPresets(saved);
      return saved;
    } catch (err) {
      await showAlert(
        err?.message || 'Die Fachpresets konnten nicht gespeichert werden.',
        { title: 'Speichern fehlgeschlagen' },
      );
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const handleOpenCreate = () => {
    setSelectedPreset(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (preset) => {
    setSelectedPreset(preset);
    setModalOpen(true);
  };

  const handleDelete = async (preset) => {
    const ok = await showConfirm(
      `Möchtest du das Preset „${preset.name}“ wirklich unwiderruflich löschen?`,
      {
        title: 'Preset löschen',
        confirmLabel: 'Löschen',
        cancelLabel: 'Abbrechen',
        danger: true,
      },
    );
    if (!ok) return;

    const next = presets.filter((p) => p.id !== preset.id);
    try {
      await persistPresets(next);
    } catch {
      /* Fehlerdialog wurde bereits angezeigt */
    }
  };

  const handleDuplicate = async (preset, index) => {
    const { badge, details } = buildPresetSummary(preset.values);
    const copy = {
      id: createPresetId(),
      name: `${preset.name} (Kopie)`.slice(0, 120),
      badge,
      details,
      values: {
        ...preset.values,
        weighting: { ...(preset.values?.weighting || { written: 2, oral: 1, tests: 1 }) },
      },
    };
    const next = [...presets];
    next.splice(index + 1, 0, copy);
    try {
      await persistPresets(next);
    } catch {
      /* Fehlerdialog wurde bereits angezeigt */
    }
  };

  const handleMove = async (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= presets.length) return;
    const next = [...presets];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    try {
      await persistPresets(next);
    } catch {
      /* Fehlerdialog wurde bereits angezeigt */
    }
  };

  const handleSortAlpha = async () => {
    const next = [...presets].sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''), 'de', { sensitivity: 'base' }),
    );
    try {
      await persistPresets(next);
    } catch {
      /* Fehlerdialog wurde bereits angezeigt */
    }
  };

  const handleSavePreset = async (saved) => {
    const existingIndex = presets.findIndex((p) => p.id === saved.id);
    let next;
    if (existingIndex >= 0) {
      next = [...presets];
      next[existingIndex] = saved;
    } else {
      next = [...presets, saved];
    }
    await persistPresets(next);
  };

  const handleRestoreDefaults = async () => {
    const ok = await showConfirm(
      'Möchtest du die Standard-Presets wiederherstellen? Bestehende Presets werden dabei nicht gelöscht, sondern Standard-Presets bei Bedarf ergänzt.',
      {
        title: 'Standard-Presets wiederherstellen',
        confirmLabel: 'Wiederherstellen',
        cancelLabel: 'Abbrechen',
      },
    );
    if (!ok) return;

    const map = new Map(presets.map((p) => [p.id, p]));
    for (const def of DEFAULT_SUBJECT_PRESETS) {
      if (!map.has(def.id)) {
        map.set(def.id, def);
      }
    }
    const next = Array.from(map.values());
    try {
      await persistPresets(next);
    } catch {
      /* Fehlerdialog wurde bereits angezeigt */
    }
  };

  return (
    <div className="view-generic-scroll program-view presets-view">
      {/* Header */}
      <div className="flex justify-between items-center mb-6 gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <Sliders size={22} style={{ color: 'var(--primary)' }} aria-hidden />
            <h1 style={{ margin: 0, fontSize: '1.5rem', color: 'var(--primary)' }}>
              Fachpresets
            </h1>
          </div>
          <p className="text-muted" style={{ margin: '0.35rem 0 0', fontSize: '0.875rem' }}>
            Verwalte zentrale Voreinstellungen für Fächer, Wochenstunden, Gewichtung und Kursoptionen.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {presets.length > 1 && (
            <button
              type="button"
              className="tab secondary flex items-center gap-1.5"
              disabled={busy}
              onClick={handleSortAlpha}
              title="Presets alphabetisch sortieren"
            >
              <ArrowDownAZ size={16} aria-hidden />
              A–Z sortieren
            </button>
          )}
          <button
            type="button"
            className="tab secondary flex items-center gap-1.5"
            disabled={busy}
            onClick={handleRestoreDefaults}
            title="Standardpresets prüfen und ergänzen"
          >
            <Sparkles size={16} aria-hidden />
            Standards ergänzen
          </button>
          <button
            type="button"
            className="primary flex items-center gap-1.5"
            disabled={busy}
            onClick={handleOpenCreate}
          >
            <Plus size={16} strokeWidth={2.5} aria-hidden />
            Neues Preset anlegen
          </button>
        </div>
      </div>

      {/* Preset Cards Grid */}
      {presets.length === 0 ? (
        <div className="glass-panel text-center" style={{ padding: '3rem 1.5rem' }}>
          <Sliders size={40} className="text-muted mx-auto mb-3" style={{ opacity: 0.5 }} aria-hidden />
          <h2 style={{ fontSize: '1.15rem', margin: '0 0 0.5rem' }}>Keine Presets vorhanden</h2>
          <p className="text-muted" style={{ maxWidth: '30rem', margin: '0 auto 1.5rem', fontSize: '0.875rem' }}>
            Erstelle eigene Presets für Unterrichtsfächer oder stelle die Standard-Vorlagen wieder her, um Fächer mit einem Klick vorzubereiten.
          </p>
          <div className="flex justify-center gap-3 flex-wrap">
            <button type="button" className="secondary" disabled={busy} onClick={handleRestoreDefaults}>
              Standard-Presets laden
            </button>
            <button type="button" className="primary" disabled={busy} onClick={handleOpenCreate}>
              Neues Preset anlegen
            </button>
          </div>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(22rem, 100%), 1fr))',
            gap: '1.25rem',
          }}
        >
          {presets.map((preset, index) => {
            const v = preset.values || {};
            const isTestsOn = v.testsWritten !== false;
            const showTestsRatio = showTestsInWeightingRatio(v);
            const testsPerKlausur = usesTestsPerKlausurRatio(v);
            const written = v.weighting?.written ?? 2;
            const oral = v.weighting?.oral ?? 1;
            const tests = v.weighting?.tests ?? 1;
            const gradeSystemLabel =
              v.gradeSystem === 'points'
                ? 'Punktesystem (0–15)'
                : v.gradeSystem === 'points_half'
                  ? 'Punkte (0,5er)'
                  : 'Klassische Noten (1–6)';
            const advRules = describeAdvancedWeighting(v);

            const ratioDisplay = testsPerKlausur
              ? `${written} : ${oral}`
              : showTestsRatio
                ? `${written} : ${oral} : ${tests}`
                : `${written} : ${oral}`;
            const ratioHint = testsPerKlausur
              ? `(Schr.:Mdl., ${getTestsPerKlausurX(v)}T = 1K)`
              : showTestsRatio
                ? '(Schr.:Mdl.:Tests)'
                : '(Schr.:Mdl.)';

            return (
              <div
                key={preset.id}
                className="glass-panel"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  padding: '1.25rem',
                  gap: '1rem',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius)',
                  transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                }}
              >
                <div>
                  {/* Card Header */}
                  <div className="flex justify-between items-start gap-2 mb-2">
                    <div style={{ minWidth: 0 }}>
                      <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-main)' }}>
                        {preset.name}
                      </h2>
                      <div className="text-muted" style={{ fontSize: '0.825rem', marginTop: '0.15rem' }}>
                        Fach: <strong>{v.subject || 'Beliebiges Fach (Vorlage)'}</strong>
                      </div>
                    </div>
                    <div className="flex gap-1 flex-wrap justify-end">
                      {v.kursstufe && (
                        <span className="preset-card-badge preset-card-badge--kursstufe">
                          Kursstufe
                        </span>
                      )}
                      {v.hours != null && Number(v.hours) > 0 && (
                        <span className="preset-card-badge">
                          {v.hours} WStd.
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Badges / Metrics */}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                      background: 'var(--surface-muted)',
                      padding: '0.75rem',
                      borderRadius: 'calc(var(--radius) - 2px)',
                      margin: '0.75rem 0',
                      fontSize: '0.825rem',
                    }}
                  >
                    <div className="flex justify-between items-center gap-2 flex-wrap">
                      <span className="text-muted">Gewichtung:</span>
                      <strong style={{ fontFamily: 'monospace', fontSize: '0.9rem' }}>
                        {ratioDisplay}
                        <span className="text-muted" style={{ fontSize: '0.75rem', marginLeft: '0.35rem', fontFamily: 'inherit', fontWeight: 400 }}>
                          {ratioHint}
                        </span>
                      </strong>
                    </div>

                    <div className="flex justify-between items-center gap-2 flex-wrap">
                      <span className="text-muted">Notensystem:</span>
                      <span>{gradeSystemLabel}</span>
                    </div>

                    {advRules.length > 0 && (
                      <div className="flex justify-between items-start gap-2 flex-wrap">
                        <span className="text-muted">Erw. Gewichtung:</span>
                        <span style={{ color: 'var(--primary)', fontWeight: 500, textAlign: 'right' }}>
                          {advRules.join(' · ')}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Options Overview */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.5rem' }}>
                    <OptionPill label="GFS" active={v.gfsAccepted !== false} />
                    <OptionPill label="Tests" active={isTestsOn} />
                    <OptionPill label="Projekte" active={v.projectsAccepted === true} />
                    <OptionPill label="Referate" active={v.referateAccepted === true} />
                  </div>
                </div>

                {/* Card Actions */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                    flexWrap: 'wrap',
                    borderTop: '1px solid var(--border)',
                    paddingTop: '0.75rem',
                  }}
                >
                  <div className="flex gap-1">
                    <button
                      type="button"
                      className="tab secondary"
                      disabled={busy || index === 0}
                      onClick={() => handleMove(index, -1)}
                      title="Nach oben verschieben"
                      aria-label={`Preset „${preset.name}“ nach oben verschieben`}
                      style={{ padding: '0.35rem 0.45rem' }}
                    >
                      <ArrowUp size={14} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="tab secondary"
                      disabled={busy || index === presets.length - 1}
                      onClick={() => handleMove(index, 1)}
                      title="Nach unten verschieben"
                      aria-label={`Preset „${preset.name}“ nach unten verschieben`}
                      style={{ padding: '0.35rem 0.45rem' }}
                    >
                      <ArrowDown size={14} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="tab secondary"
                      disabled={busy}
                      onClick={() => handleDuplicate(preset, index)}
                      title="Preset duplizieren"
                      aria-label={`Preset „${preset.name}“ duplizieren`}
                      style={{ padding: '0.35rem 0.45rem' }}
                    >
                      <Copy size={14} aria-hidden />
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="tab secondary flex items-center gap-1.5"
                      disabled={busy}
                      onClick={() => handleOpenEdit(preset)}
                      style={{ fontSize: '0.825rem', padding: '0.35rem 0.65rem' }}
                    >
                      <Edit2 size={14} aria-hidden />
                      Bearbeiten
                    </button>
                    <button
                      type="button"
                      className="danger flex items-center gap-1.5"
                      disabled={busy}
                      onClick={() => handleDelete(preset)}
                      style={{ fontSize: '0.825rem', padding: '0.35rem 0.65rem' }}
                    >
                      <Trash2 size={14} aria-hidden />
                      Löschen
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit / Create Modal */}
      <PresetEditModal
        open={modalOpen}
        preset={selectedPreset}
        onSave={handleSavePreset}
        onClose={() => setModalOpen(false)}
      />
    </div>
  );
}

function OptionPill({ label, active }) {
  return (
    <span
      className={`preset-option-pill${active ? ' preset-option-pill--active' : ''}`}
    >
      {active ? <CheckCircle2 size={12} aria-hidden /> : <XCircle size={12} style={{ opacity: 0.6 }} aria-hidden />}
      {label}
    </span>
  );
}
