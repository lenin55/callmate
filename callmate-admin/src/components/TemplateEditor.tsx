import { useId, useMemo, useState, type FormEvent } from 'react';
import { LANG } from '@callmate/shared';
import type { Template, TemplateInput } from '../lib/api';
import { scriptClass } from '../lib/scripts';
import { previewOpening, SAMPLE_USER, validateTemplate } from '../lib/templates';
import { LockBadge } from './Controls';

interface Props {
  template: Template;
  onSave(input: TemplateInput): Promise<unknown>;
  onCancel(): void;
}

/** Edits one language × region opening. Validation mirrors the server; the preview is what Arjun would say for Lenin. */
export function TemplateEditor({ template, onSave, onCancel }: Props) {
  const id = useId();
  const lang = template.language;
  const [value, setValue] = useState<TemplateInput>({
    disclosure: template.disclosure, recordingNotice: template.recordingNotice, translation: template.translation,
  });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errors = validateTemplate(value);
  const invalid = Object.keys(errors).length > 0;
  const preview = useMemo(() => previewOpening(lang, value), [lang, value]);
  const set = (k: keyof TemplateInput) => (e: { target: { value: string } }) => {
    setTouched(true);
    setValue(v => ({ ...v, [k]: k === 'translation' && e.target.value === '' ? null : e.target.value }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (invalid) return;
    setBusy(true); setError(null);
    try { await onSave(value); }
    catch (err) { setError(err instanceof Error ? err.message : 'Couldn’t save'); setBusy(false); }
  };
  const showErr = (k: keyof TemplateInput) => touched && errors[k];

  return (
    <form className="tpl-editor" onSubmit={submit} noValidate aria-label={`Edit ${LANG[lang].name} template`}>
      <div className="tpl-fields">
        <label className="field">
          <span className="field-label">Disclosure <small>(must keep {'{user}'} and “AI”)</small></span>
          <textarea id={`${id}-d`} className={`input ${scriptClass(lang)}`} lang={lang} rows={3} value={value.disclosure} onChange={set('disclosure')}
            aria-invalid={!!showErr('disclosure')} aria-describedby={`${id}-de`} />
          <span id={`${id}-de`} className={showErr('disclosure') ? 'field-error' : 'field-hint'}>
            {showErr('disclosure') || 'Placeholders: {assistant} voice name, {user} the user in this language, {userName} plain name'}
          </span>
        </label>
        <label className="field">
          <span className="field-label">Recording notice</span>
          <textarea className={`input ${scriptClass(lang)}`} lang={lang} rows={2} value={value.recordingNotice} onChange={set('recordingNotice')}
            aria-invalid={!!showErr('recordingNotice')} />
          {showErr('recordingNotice') && <span className="field-error">{showErr('recordingNotice')}</span>}
        </label>
        {lang !== 'en' && (
          <label className="field">
            <span className="field-label">English translation <small>(shown to the user under the line)</small></span>
            <textarea className="input" lang="en" rows={2} value={value.translation ?? ''} onChange={set('translation')}
              aria-invalid={!!showErr('translation')} />
            {showErr('translation') && <span className="field-error">{showErr('translation')}</span>}
          </label>
        )}
      </div>
      <div className="tpl-preview">
        <div className="disclose">
          <div className="cf-lock"><LockBadge>Always said first · can’t be disabled</LockBadge></div>
          <p className="field-label">Preview · {SAMPLE_USER.assistant} calling for {SAMPLE_USER.displayName}</p>
          <p className={`native ${scriptClass(lang)}`} lang={lang} data-testid="tpl-preview">{preview.text}</p>
          {preview.tr && <p className="tr" lang="en">{preview.tr}</p>}
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="btn-row end">
          <button type="button" className="btn soft" onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy || (touched && invalid)}>{busy ? 'Saving…' : 'Save new version'}</button>
        </div>
      </div>
    </form>
  );
}
