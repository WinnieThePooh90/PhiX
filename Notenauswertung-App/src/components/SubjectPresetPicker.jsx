import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ChevronDown, Sparkles, Search, PlusCircle, Check } from 'lucide-react';
import { getSubjectPresets, fetchSubjectPresets } from '../data/subjectPresets';

const SEARCH_THRESHOLD = 5;

/**
 * Wiederverwendbares Dropdown zur Auswahl von Fachpresets
 * (genutzt in SettingsView und NewCourseForm).
 */
export default function SubjectPresetPicker({
  onSelect,
  disabled = false,
  selectedPresetId = null,
  buttonLabel = 'Fachpresets',
  buttonClassName = 'tab secondary course-archived-allow subject-presets-btn',
  align = 'right',
  onSaveCurrentAsPreset = null,
}) {
  const [presets, setPresets] = useState(() => getSubjectPresets());
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const wrapRef = useRef(null);
  const searchInputRef = useRef(null);

  useEffect(() => {
    void fetchSubjectPresets().then((list) => {
      if (Array.isArray(list)) setPresets(list);
    });
    const onPresetsChanged = (e) => {
      if (Array.isArray(e.detail)) setPresets(e.detail);
      else setPresets(getSubjectPresets());
    };
    window.addEventListener('phix-presets-changed', onPresetsChanged);
    return () => window.removeEventListener('phix-presets-changed', onPresetsChanged);
  }, []);

  const closePicker = () => {
    setOpen(false);
    setSearchQuery('');
  };

  useEffect(() => {
    if (!open || presets.length < SEARCH_THRESHOLD) return undefined;
    const id = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [open, presets.length]);

  useEffect(() => {
    if (!open) return undefined;
    const handleClickOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        closePicker();
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') closePicker();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const showSearch = presets.length >= SEARCH_THRESHOLD;

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return presets;
    const tokens = q.split(/\s+/).filter(Boolean);
    return presets.filter((preset) => {
      const hay = [
        preset.name,
        preset.values?.subject,
        preset.badge,
        preset.details,
        preset.values?.kursstufe ? 'kursstufe ks' : '',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }, [presets, searchQuery]);

  const handlePick = (preset) => {
    closePicker();
    onSelect?.(preset);
  };

  const handleSaveCurrent = () => {
    closePicker();
    onSaveCurrentAsPreset?.();
  };

  return (
    <div className="subject-presets-wrap" ref={wrapRef}>
      <button
        type="button"
        className={buttonClassName}
        disabled={disabled}
        onClick={() => {
          if (open) closePicker();
          else setOpen(true);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Fachpresets auswählen"
      >
        <Sparkles size={15} aria-hidden />
        <span>{buttonLabel}</span>
        <ChevronDown
          size={14}
          style={{
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.15s ease',
          }}
          aria-hidden
        />
      </button>

      {open && (
        <div
          className={`subject-presets-dropdown glass-panel${align === 'left' ? ' subject-presets-dropdown--left' : ''}`}
          role="menu"
          aria-label="Fachpresets"
        >
          <div className="subject-presets-header">
            <span className="subject-presets-title">Fachpreset auswählen</span>
            <span className="subject-presets-subtitle">
              Voreinstellungen für Wochenstunden, Gewichtung und Optionen laden.
            </span>
          </div>

          {showSearch && (
            <div className="subject-presets-search">
              <Search size={14} className="subject-presets-search__icon" aria-hidden />
              <input
                ref={searchInputRef}
                type="search"
                className="subject-presets-search__input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Preset oder Fach suchen…"
                aria-label="Fachpresets durchsuchen"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          )}

          <div className="subject-presets-list">
            {presets.length === 0 ? (
              <div className="subject-presets-empty">
                Noch keine Fachpresets angelegt.
              </div>
            ) : filteredPresets.length === 0 ? (
              <div className="subject-presets-empty">
                Keine Treffer für „{searchQuery.trim()}“.
              </div>
            ) : (
              filteredPresets.map((preset) => {
                const isSelected = selectedPresetId != null && preset.id === selectedPresetId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`subject-preset-item${isSelected ? ' subject-preset-item--selected' : ''}`}
                    role="menuitem"
                    onClick={() => handlePick(preset)}
                  >
                    <div className="subject-preset-item-top">
                      <strong className="subject-preset-item-name">
                        {isSelected ? <Check size={13} aria-hidden /> : null}
                        <span>{preset.name}</span>
                      </strong>
                      {preset.badge && (
                        <span className="subject-preset-item-badge">{preset.badge}</span>
                      )}
                    </div>
                    {preset.details && (
                      <span className="subject-preset-item-desc">{preset.details}</span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {typeof onSaveCurrentAsPreset === 'function' && (
            <div className="subject-presets-footer">
              <button
                type="button"
                className="subject-presets-footer-btn"
                role="menuitem"
                onClick={handleSaveCurrent}
              >
                <PlusCircle size={14} aria-hidden />
                <span>Aktuelles Fach als Preset speichern</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
