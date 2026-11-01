import React, { useState, useEffect } from 'react';
import { Plus, Edit2, Trash2, Sliders, CheckCircle2, XCircle, Sparkles } from 'lucide-react';
import {
  getSubjectPresets,
  fetchSubjectPresets,
  saveSubjectPresets,
  DEFAULT_SUBJECT_PRESETS,
} from '../data/subjectPresets';
import PresetEditModal from '../components/PresetEditModal';
import { useDialog } from '../components/PhixDialog';

export default function PresetsView() {
  const [presets, setPresets] = useState(() => getSubjectPresets());
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState(null);
  const { showConfirm, showAlert } = useDialog();

  useEffect(() => {
    // Initial fetch vom Server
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
    setPresets(next);
    await saveSubjectPresets(next);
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
    setPresets(next);
    await saveSubjectPresets(next);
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
    setPresets(next);
    await saveSubjectPresets(next);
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
          <button
            type="button"
            className="tab secondary flex items-center gap-1.5"
            onClick={handleRestoreDefaults}
            title="Standardpresets prüfen und ergänzen"
          >
            <Sparkles size={16} aria-hidden />
            Standards ergänzen
          </button>
          <button
            type="button"
            className="primary flex items-center gap-1.5"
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
          <div className="flex justify-center gap-3">
            <button type="button" className="secondary" onClick={handleRestoreDefaults}>
              Standard-Presets laden
            </button>
            <button type="button" className="primary" onClick={handleOpenCreate}>
              Neues Preset anlegen
            </button>
          </div>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(22rem, 1fr))',
            gap: '1.25rem',
          }}
        >
          {presets.map((preset) => {
            const v = preset.values || {};
            const isTestsOn = v.testsWritten !== false;
            const written = v.weighting?.written ?? 2;
            const oral = v.weighting?.oral ?? 1;
            const tests = v.weighting?.tests ?? 1;
            const gradeSystemLabel =
              v.gradeSystem === 'points'
                ? 'Punktesystem'
                : v.gradeSystem === 'points_half'
                ? 'Punkte (0,5er)'
                : 'Klassische Noten (1–6)';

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
                    <div>
                      <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-main)' }}>
                        {preset.name}
                      </h2>
                      <div className="text-muted" style={{ fontSize: '0.825rem', marginTop: '0.15rem' }}>
                        Fach: <strong>{v.subject || '—'}</strong>
                      </div>
                    </div>
                    <div className="flex gap-1 flex-wrap justify-end">
                      {v.kursstufe && (
                        <span
                          style={{
                            fontSize: '0.725rem',
                            fontWeight: 600,
                            padding: '0.15rem 0.45rem',
                            borderRadius: '9999px',
                            background: 'hsl(var(--accent) / 0.15)',
                            color: 'var(--accent)',
                          }}
                        >
                          Kursstufe
                        </span>
                      )}
                      <span
                        style={{
                          fontSize: '0.725rem',
                          fontWeight: 600,
                          padding: '0.15rem 0.45rem',
                          borderRadius: '9999px',
                          background: 'hsl(var(--primary) / 0.15)',
                          color: 'var(--primary)',
                        }}
                      >
                        {v.hours ?? 2} WStd.
                      </span>
                    </div>
                  </div>

                  {/* Badges / Metrics */}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                      background: 'var(--surface-hover, hsl(var(--muted) / 0.3))',
                      padding: '0.75rem',
                      borderRadius: 'calc(var(--radius) - 2px)',
                      margin: '0.75rem 0',
                      fontSize: '0.825rem',
                    }}
                  >
                    <div className="flex justify-between items-center">
                      <span className="text-muted">Gewichtung:</span>
                      <strong style={{ fontFamily: 'monospace', fontSize: '0.9rem' }}>
                        {isTestsOn ? `${written} : ${oral} : ${tests}` : `${written} : ${oral}`}
                        <span className="text-muted" style={{ fontSize: '0.75rem', marginLeft: '0.35rem', fontFamily: 'inherit' }}>
                          ({isTestsOn ? 'Schr.:Mdl.:Tests' : 'Schr.:Mdl.'})
                        </span>
                      </strong>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-muted">Notensystem:</span>
                      <span>{gradeSystemLabel}</span>
                    </div>

                    {v.advancedWeightingEnabled && (
                      <div className="flex justify-between items-center">
                        <span className="text-muted">Erw. Gewichtung:</span>
                        <span style={{ color: 'var(--primary)', fontWeight: 500 }}>
                          {v.testsAsHalfExam
                            ? 'Tests = halbe Klausur'
                            : v.testsAsOral
                            ? 'Tests wie mündlich'
                            : v.testsPerKlausurEnabled
                            ? `${v.testsPerKlausur || 10} Tests = 1 KA`
                            : 'Aktiv'}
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
                    justifyContent: 'flex-end',
                    gap: '0.5rem',
                    borderTop: '1px solid var(--border)',
                    paddingTop: '0.75rem',
                  }}
                >
                  <button
                    type="button"
                    className="tab secondary flex items-center gap-1.5"
                    onClick={() => handleOpenEdit(preset)}
                    style={{ fontSize: '0.825rem', padding: '0.35rem 0.65rem' }}
                  >
                    <Edit2 size={14} aria-hidden />
                    Bearbeiten
                  </button>
                  <button
                    type="button"
                    className="danger flex items-center gap-1.5"
                    onClick={() => handleDelete(preset)}
                    style={{ fontSize: '0.825rem', padding: '0.35rem 0.65rem' }}
                  >
                    <Trash2 size={14} aria-hidden />
                    Löschen
                  </button>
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
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.25rem',
        padding: '0.15rem 0.45rem',
        borderRadius: '4px',
        fontSize: '0.75rem',
        fontWeight: 500,
        background: active ? 'hsl(142 71% 45% / 0.12)' : 'hsl(var(--muted) / 0.4)',
        color: active ? 'hsl(142 71% 35%)' : 'var(--text-muted)',
        border: `1px solid ${active ? 'hsl(142 71% 45% / 0.3)' : 'transparent'}`,
      }}
    >
      {active ? <CheckCircle2 size={12} aria-hidden /> : <XCircle size={12} style={{ opacity: 0.6 }} aria-hidden />}
      {label}
    </span>
  );
}
