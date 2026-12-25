import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Sliders } from 'lucide-react';
import PhixCheckboxOption from './PhixCheckboxOption';
import DeferredNumberInput, { parseCommittedNumber } from './DeferredNumberInput';
import AdvancedWeightingSettings from './AdvancedWeightingSettings';
import WeightingPercentHint from './WeightingPercentHint';
import NotensystemHelpButton from './NotensystemHelpButton';
import {
  showTestsInWeightingRatio,
  isTestsWeightComputed,
  resolveCourseWeighting,
  formatComputedTestsWeight,
  patchAdvancedWeightingToggle,
  resolveReferatModeToggle,
} from '../utils/courseWeightingOptions';
import {
  buildPresetSummary,
  normalizePresetValues,
  createPresetId,
} from '../data/subjectPresets';
import { isSportSubject } from '../utils/calculator';
import { selectInputOnFocus } from '../utils/selectOnFocus';

const DEFAULT_FORM = {
  name: '',
  subject: '',
  kursstufe: false,
  hours: '',
  gradeSystem: 'classic',
  weighting: { written: 2, oral: 1, tests: 1 },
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
};

function readFormNumber(formEl, name, opts) {
  const el = formEl?.elements?.namedItem?.(name);
  if (!el || typeof el.value !== 'string') return undefined;
  return parseCommittedNumber(el.value, opts);
}

function buildInitialForm(preset) {
  if (!preset) return DEFAULT_FORM;
  const normalized = normalizePresetValues(preset.values);
  return {
    name: preset.name || '',
    ...normalized,
    hours: normalized.hours != null ? String(normalized.hours) : '',
  };
}

export default function PresetEditModal({ open, preset, onSave, onClose }) {
  if (!open) return null;
  const instanceKey = preset?.id || `new:${preset?.name || ''}`;
  return (
    <PresetEditModalInner
      key={instanceKey}
      preset={preset}
      onSave={onSave}
      onClose={onClose}
    />
  );
}

function PresetEditModalInner({ preset, onSave, onClose }) {
  const isEditing = Boolean(preset?.id);
  const [form, setForm] = useState(() => buildInitialForm(preset));
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      // Geöffneten PhixDialog (z. B. BW-Warnung / Notensystem-Hilfe) nicht mit diesem Modal mitschließen
      if (document.querySelector('.phix-dialog-overlay')) return;
      if (saving) return;
      onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [saving, onClose]);

  const handleSubjectChange = (e) => {
    const val = e.target.value;
    setForm((prev) => {
      // Wenn der Name leer war oder genau mit dem vorherigen Fach übereinstimmte, automatisch synchronisieren
      const syncName = !prev.name || prev.name === prev.subject;
      const gradeSystem =
        prev.kursstufe === true && isSportSubject(val)
          ? 'points_half'
          : prev.gradeSystem;
      return {
        ...prev,
        subject: val,
        name: syncName ? val : prev.name,
        gradeSystem,
      };
    });
  };

  const handleKursstufeChange = (checked) => {
    setForm((prev) => {
      const targetPointsSystem = isSportSubject(prev.subject) ? 'points_half' : 'points';
      return {
        ...prev,
        kursstufe: checked,
        gradeSystem: checked ? targetPointsSystem : 'classic',
      };
    });
  };

  const setWeightingField = (name, value) => {
    setForm((prev) => ({
      ...prev,
      weighting: { ...prev.weighting, [name]: value },
    }));
  };

  const showTestsRatio = showTestsInWeightingRatio(form);
  const testsWeightComputed = isTestsWeightComputed(form);
  const effectiveWeighting = resolveCourseWeighting(form.weighting, form, {}, {});

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    const formEl = e.currentTarget;
    const nameTrim = form.name.trim();
    const subjectTrim = form.subject.trim();
    if (!nameTrim) {
      setError('Bitte gib einen Namen für das Preset an.');
      return;
    }

    // Aktuelle DOM-Werte synchron auslesen, falls der Nutzer direkt „Enter“ im Eingabefeld drückt
    const hoursEl = formEl?.elements?.namedItem?.('hours');
    const rawHoursStr = typeof hoursEl?.value === 'string' ? hoursEl.value.trim() : String(form.hours ?? '').trim();
    let hours = null;
    if (rawHoursStr !== '') {
      const parsedHours = Number(rawHoursStr.replace(',', '.'));
      if (!Number.isFinite(parsedHours) || parsedHours < 1 || parsedHours > 20) {
        setError('Wochenstunden müssen zwischen 1 und 20 liegen (oder leer bleiben).');
        return;
      }
      hours = Math.round(parsedHours);
    }
    const written = readFormNumber(formEl, 'written', { min: 0, defaultValue: 0 }) ?? form.weighting?.written ?? 0;
    const oral = readFormNumber(formEl, 'oral', { min: 0, defaultValue: 0 }) ?? form.weighting?.oral ?? 0;
    const tests = testsWeightComputed
      ? (form.weighting?.tests ?? 1)
      : (readFormNumber(formEl, 'tests', { min: 0, defaultValue: 0 }) ?? form.weighting?.tests ?? 0);
    const testsPerKlausur =
      readFormNumber(formEl, 'testsPerKlausur', { integer: true, min: 1, max: 99, defaultValue: 10 }) ?? form.testsPerKlausur;
    const referatWrittenPercent =
      readFormNumber(formEl, 'referatWrittenPercent', { integer: true, min: 0, max: 100, defaultValue: 100 }) ?? form.referatWrittenPercent;
    const referatOralPercent =
      readFormNumber(formEl, 'referatOralPercent', { integer: true, min: 0, max: 100, defaultValue: 100 }) ?? form.referatOralPercent;
    const referatFinalPercent =
      readFormNumber(formEl, 'referatFinalPercent', { integer: true, min: 0, max: 100, defaultValue: 100 }) ?? form.referatFinalPercent;

    const values = normalizePresetValues({
      ...form,
      subject: subjectTrim,
      hours,
      weighting: { written, oral, tests },
      testsPerKlausur,
      referatWrittenPercent,
      referatOralPercent,
      referatFinalPercent,
    });

    const showTestsNow = showTestsInWeightingRatio(values);
    const manualSum =
      showTestsNow && !isTestsWeightComputed(values)
        ? values.weighting.written + values.weighting.oral + values.weighting.tests
        : values.weighting.written + values.weighting.oral;
    if (manualSum <= 0) {
      setError('Die Summe der aktiven Gewichtungen muss größer als 0 sein.');
      return;
    }

    const { badge, details } = buildPresetSummary(values);

    const savedPreset = {
      id: preset?.id || createPresetId(),
      name: nameTrim,
      badge,
      details,
      values,
    };

    setError(null);
    setSaving(true);
    try {
      await onSave(savedPreset);
      onClose();
    } catch (err) {
      setError(err?.message || 'Das Preset konnte nicht gespeichert werden.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="oral-formula-modal-backdrop"
      role="presentation"
      onClick={() => {
        if (!saving) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.55)',
        backdropFilter: 'blur(3px)',
        zIndex: 10000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        className="glass-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="preset-modal-title"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 'min(44rem, 100%)',
          maxHeight: 'min(90vh, 100%)',
          overflowY: 'auto',
          padding: '1.5rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.25)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Sliders size={20} style={{ color: 'var(--primary)' }} aria-hidden />
            <h2 id="preset-modal-title" style={{ margin: 0, fontSize: '1.2rem' }}>
              {isEditing ? `Preset „${preset.name}“ bearbeiten` : 'Neues Preset anlegen'}
            </h2>
          </div>
          <button
            type="button"
            className="tab secondary"
            disabled={saving}
            onClick={onClose}
            aria-label="Schließen"
            style={{ width: '2rem', height: '2rem', minWidth: '2rem', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={18} strokeWidth={2} aria-hidden />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            style={{
              padding: '0.6rem 0.8rem',
              background: 'hsl(var(--danger-hsl) / 0.12)',
              border: '1px solid hsl(var(--danger-hsl) / 0.35)',
              color: 'var(--danger)',
              borderRadius: 'var(--radius)',
              fontSize: '0.875rem',
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Basisdaten */}
          <section>
            <h3 style={{ fontSize: '1rem', margin: '0 0 0.75rem' }}>Preset- &amp; Fachdaten</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(13rem, 1fr))', gap: '1rem' }}>
              <div>
                <label className="text-muted" style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.85rem' }}>
                  Preset-Name *
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="z. B. Physik 2-stündig"
                  className="w-full"
                  maxLength={120}
                  required
                />
              </div>
              <div>
                <label className="text-muted" style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.85rem' }}>
                  Fach (optional)
                </label>
                <input
                  type="text"
                  value={form.subject}
                  onChange={handleSubjectChange}
                  placeholder="Leer = beliebiges Fach"
                  className="w-full"
                  maxLength={120}
                />
                <span className="text-muted" style={{ display: 'block', fontSize: '0.72rem', marginTop: '0.2rem' }}>
                  Leer lassen für Vorlagen wie „Nebenfach 2-stündig“.
                </span>
              </div>
              <div>
                <label className="text-muted" style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.85rem' }}>
                  Wochenstunden (optional)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  name="hours"
                  value={form.hours ?? ''}
                  onChange={(e) => setForm((p) => ({ ...p, hours: e.target.value }))}
                  onFocus={selectInputOnFocus}
                  placeholder="Leer = unverändert"
                  className="w-full"
                />
                <span className="text-muted" style={{ display: 'block', fontSize: '0.72rem', marginTop: '0.2rem' }}>
                  Leer lassen, wenn variabel (beim Anwenden unverändert).
                </span>
              </div>
              <div>
                <label className="text-muted" style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.85rem' }}>
                  Kursstufe
                </label>
                <div style={{ paddingTop: '0.35rem' }}>
                  <PhixCheckboxOption
                    checked={form.kursstufe}
                    onChange={(e) => handleKursstufeChange(e.target.checked)}
                  >
                    Kursstufe aktiv
                  </PhixCheckboxOption>
                </div>
              </div>
            </div>
          </section>

          {/* Notensystem & Optionen */}
          <section>
            <h3 style={{ fontSize: '1rem', margin: '0 0 0.75rem' }}>Notensystem &amp; Optionen</h3>
            <div style={{ marginBottom: '1rem' }}>
              <div className="flex items-center gap-2 text-muted" style={{ marginBottom: '0.25rem', fontSize: '0.85rem' }}>
                <span>Notensystem</span>
                <NotensystemHelpButton />
              </div>
              <select
                value={form.gradeSystem}
                onChange={(e) => setForm((p) => ({ ...p, gradeSystem: e.target.value }))}
                style={{ width: '100%', maxWidth: '20rem', padding: '0.45rem 0.5rem' }}
              >
                <option value="classic">Klassisches Notensystem (1–6)</option>
                <option value="points">Punktesystem (0–15)</option>
                <option value="points_half">Punktesystem in 0,5er Schritten</option>
              </select>
            </div>

            <div className="settings-course-check-options" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(14rem, 1fr))', gap: '0.75rem' }}>
              <PhixCheckboxOption
                checked={form.testsWritten !== false}
                onChange={(e) => setForm((p) => ({ ...p, testsWritten: e.target.checked }))}
              >
                Tests werden geschrieben
              </PhixCheckboxOption>
              <PhixCheckboxOption
                checked={form.gfsAccepted !== false}
                onChange={(e) => setForm((p) => ({ ...p, gfsAccepted: e.target.checked }))}
              >
                GFS werden angenommen
              </PhixCheckboxOption>
              <PhixCheckboxOption
                checked={form.projectsAccepted === true}
                onChange={(e) => setForm((p) => ({ ...p, projectsAccepted: e.target.checked }))}
              >
                Projekte werden durchgeführt
              </PhixCheckboxOption>
              <PhixCheckboxOption
                checked={form.referateAccepted === true}
                onChange={(e) => setForm((p) => ({
                  ...p,
                  referateAccepted: e.target.checked,
                  referatAsExam: false,
                  referatAsOral: e.target.checked,
                  referatWrittenPercentEnabled: false,
                  referatOralPercentEnabled: false,
                  referatFinalPercentEnabled: false,
                }))}
              >
                Referate werden gehalten
              </PhixCheckboxOption>
            </div>
          </section>

          {/* Gewichtung */}
          <section>
            <h3 style={{ fontSize: '1rem', margin: '0 0 0.5rem' }}>Gewichtung</h3>
            <p className="text-muted" style={{ fontSize: '0.8rem', margin: '0 0 0.75rem' }}>
              Gewichtung im Verhältnis angeben (z. B. 2:1, 0:1 oder 2:1:1).
            </p>
            {showTestsRatio ? (
              <div className="weighting-ratio-grid mt-2">
                <label className="text-muted" style={{ display: 'block', fontSize: '0.8rem' }}>Schriftlich</label>
                <span className="weighting-ratio-grid__sep-slot" aria-hidden />
                <label className="text-muted" style={{ display: 'block', fontSize: '0.8rem' }}>Mündlich</label>
                <span className="weighting-ratio-grid__sep-slot" aria-hidden />
                <label className="text-muted" style={{ display: 'block', fontSize: '0.8rem' }}>Tests</label>
                <DeferredNumberInput name="written" value={form.weighting.written} defaultValue={0} min={0} onChange={(v) => setWeightingField('written', v)} onFocus={selectInputOnFocus} className="w-full" />
                <span className="weighting-ratio-grid__colon" aria-hidden>:</span>
                <DeferredNumberInput name="oral" value={form.weighting.oral} defaultValue={0} min={0} onChange={(v) => setWeightingField('oral', v)} onFocus={selectInputOnFocus} className="w-full" />
                <span className="weighting-ratio-grid__colon" aria-hidden>:</span>
                <DeferredNumberInput
                  name="tests"
                  value={testsWeightComputed ? formatComputedTestsWeight(effectiveWeighting?.tests) : form.weighting.tests}
                  defaultValue={0}
                  min={0}
                  onChange={(v) => setWeightingField('tests', v)}
                  onFocus={selectInputOnFocus}
                  className={`w-full${testsWeightComputed ? ' weighting-ratio-grid__tests-computed' : ''}`}
                  readOnly={testsWeightComputed}
                  disabled={testsWeightComputed}
                />
              </div>
            ) : (
              <div className="weighting-ratio-grid mt-2" style={{ gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)' }}>
                <label className="text-muted" style={{ display: 'block', fontSize: '0.8rem' }}>Schriftlich</label>
                <span className="weighting-ratio-grid__sep-slot" aria-hidden />
                <label className="text-muted" style={{ display: 'block', fontSize: '0.8rem' }}>Mündlich</label>
                <DeferredNumberInput name="written" value={form.weighting.written} defaultValue={0} min={0} onChange={(v) => setWeightingField('written', v)} onFocus={selectInputOnFocus} className="w-full" />
                <span className="weighting-ratio-grid__colon" aria-hidden>:</span>
                <DeferredNumberInput name="oral" value={form.weighting.oral} defaultValue={0} min={0} onChange={(v) => setWeightingField('oral', v)} onFocus={selectInputOnFocus} className="w-full" />
              </div>
            )}
            <WeightingPercentHint
              weighting={effectiveWeighting}
              showTestsColumn={showTestsRatio}
              testsWeightAuto={testsWeightComputed}
            />

            {/* Erweiterte Gewichtungseinstellungen */}
            <div style={{ marginTop: '1rem' }}>
              <AdvancedWeightingSettings
                advancedEnabled={form.advancedWeightingEnabled === true}
                onAdvancedEnabledChange={(checked) => setForm((c) => ({ ...c, ...patchAdvancedWeightingToggle(checked, c) }))}
                testsAsHalfExam={form.testsAsHalfExam === true}
                onTestsAsHalfExamChange={(checked) => setForm((c) => ({
                  ...c,
                  testsAsHalfExam: checked,
                  testsAsOral: checked ? false : c.testsAsOral,
                  testsPerKlausurEnabled: checked ? false : c.testsPerKlausurEnabled,
                }))}
                testsAsOral={form.testsAsOral === true}
                onTestsAsOralChange={(checked) => setForm((c) => ({
                  ...c,
                  testsAsOral: checked,
                  testsAsHalfExam: checked ? false : c.testsAsHalfExam,
                  testsPerKlausurEnabled: checked ? false : c.testsPerKlausurEnabled,
                }))}
                testsPerKlausurEnabled={form.testsPerKlausurEnabled === true}
                onTestsPerKlausurEnabledChange={(checked) => setForm((c) => ({
                  ...c,
                  testsPerKlausurEnabled: checked,
                  testsAsHalfExam: checked ? false : c.testsAsHalfExam,
                  testsAsOral: checked ? false : c.testsAsOral,
                  testsPerKlausur: c.testsPerKlausur > 0 ? c.testsPerKlausur : 10,
                }))}
                testsPerKlausur={form.testsPerKlausur ?? 10}
                onTestsPerKlausurChange={(v) => setForm((c) => ({ ...c, testsPerKlausur: v }))}
                testsWritten={form.testsWritten !== false}
                referateAccepted={form.referateAccepted === true}
                referatAsExam={form.referatAsExam === true}
                referatAsOral={form.referatAsOral === true}
                referatWrittenPercentEnabled={form.referatWrittenPercentEnabled === true}
                referatWrittenPercent={form.referatWrittenPercent ?? 100}
                onReferatWrittenPercentChange={(v) => setForm((c) => ({ ...c, referatWrittenPercent: v }))}
                referatOralPercentEnabled={form.referatOralPercentEnabled === true}
                referatOralPercent={form.referatOralPercent ?? 100}
                onReferatOralPercentChange={(v) => setForm((c) => ({ ...c, referatOralPercent: v }))}
                referatFinalPercentEnabled={form.referatFinalPercentEnabled === true}
                referatFinalPercent={form.referatFinalPercent ?? 100}
                onReferatFinalPercentChange={(v) => setForm((c) => ({ ...c, referatFinalPercent: v }))}
                onReferatModeChange={(mode, checked) => setForm((c) => ({
                  ...c,
                  ...resolveReferatModeToggle(mode, checked, c),
                }))}
              />
            </div>
          </section>

          {/* Dialog Aktionen */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', borderTop: '1px solid var(--border)', paddingTop: '1rem', marginTop: '0.5rem' }}>
            <button type="button" className="secondary" disabled={saving} onClick={onClose}>
              Abbrechen
            </button>
            <button type="submit" className="primary" disabled={saving}>
              {saving
                ? 'Speichere…'
                : isEditing
                  ? 'Änderungen speichern'
                  : 'Preset erstellen'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
