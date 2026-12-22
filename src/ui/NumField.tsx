import { useContext, useEffect, useId, useState } from 'react';
import { FieldErrorReport } from './fieldErrors';

export type Parse = (text: string) => { ok: true; value: number | null } | { ok: false };

/** Empty -> null (value cleared). Accepts "," as decimal separator. */
export function numberParser(o: { min: number; max?: number; maxDecimals?: number; integer?: boolean }): Parse {
  return (raw) => {
    const text = raw.trim().replace(',', '.');
    if (text === '') return { ok: true, value: null };
    const re = o.integer ? /^\d+$/ : o.maxDecimals !== undefined ? new RegExp(`^\\d+(\\.\\d{1,${o.maxDecimals}})?$`) : /^\d+(\.\d+)?$/;
    if (!re.test(text)) return { ok: false };
    const n = Number(text);
    if (!Number.isFinite(n) || n < o.min || (o.max !== undefined && n > o.max)) return { ok: false };
    return { ok: true, value: n };
  };
}

interface Props {
  label: string;
  value: number | null | undefined;
  parse: Parse;
  error: string;
  /** Called only with valid input; null = field cleared. */
  onValue: (v: number | null) => void;
  hint?: string;
  after?: React.ReactNode;
  /** Shown and reported when the user leaves the field empty. */
  emptyValue?: number;
}

/** Text input that keeps what the user typed, shows an inline error and reports only valid values. */
export function NumField({ label, value, parse, error, onValue, hint, after, emptyValue }: Props) {
  const id = useId();
  const [text, setText] = useState(value == null ? '' : String(value));
  const [bad, setBad] = useState(false);
  const report = useContext(FieldErrorReport);
  // While the field shows an error, Find gear waits (the inputs still hold the last valid value, not the text shown).
  useEffect(() => { report(id, bad); }, [report, id, bad]);
  useEffect(() => () => report(id, false), [report, id]);
  // Follow outside changes (reset, shared link) unless the user is mid-edit on something invalid.
  useEffect(() => {
    if (bad) return;
    const p = parse(text);
    if (!p.ok || p.value !== (value ?? null)) setText(value == null ? '' : String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  // The limits changed (another spec): check the text again, so a value the new limit refuses is marked, not kept silently.
  useEffect(() => {
    // Without an error the value is what the field shows (or will, if it changed in the same update); with one, only the text is.
    const p = parse(bad ? text : value == null ? '' : String(value));
    if (!p.ok && !bad) setBad(true);
    if (p.ok && bad) { setBad(false); onValue(p.value); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parse]);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field-row">
        <input
          id={id} type="text" inputMode="decimal" autoComplete="off" value={text}
          onBlur={() => { if (emptyValue !== undefined && text.trim() === '') { setText(String(emptyValue)); setBad(false); onValue(emptyValue); } }}
          aria-invalid={bad || undefined} aria-describedby={bad ? `${id}-err` : undefined}
          onChange={(e) => {
            const raw = e.target.value;
            setText(raw);
            if (/^\s*\d+[.,]\s*$/.test(raw)) { setBad(false); return; } // "30." is still being typed
            const p = parse(raw);
            setBad(!p.ok);
            if (p.ok) onValue(p.value);
          }}
        />
        {after}
      </div>
      {hint && !bad && <small className="field-hint">{hint}</small>}
      {bad && <small id={`${id}-err`} className="field-error" role="alert">{error}</small>}
    </div>
  );
}
