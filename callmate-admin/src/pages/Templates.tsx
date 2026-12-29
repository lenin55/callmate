import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LANG, LANG_IDS } from '@callmate/shared';
import { LockBadge } from '../components/Controls';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/Layout';
import { Empty, ErrorState, Loading } from '../components/States';
import { TemplateEditor } from '../components/TemplateEditor';
import { useToast } from '../components/Toast';
import { api, type Template } from '../lib/api';
import { useCanEdit } from '../lib/auth';
import { fmtDateTime } from '../lib/format';
import { scriptClass } from '../lib/scripts';
import { previewOpening } from '../lib/templates';

const order = (t: Template) => LANG_IDS.indexOf(t.language);

export function Templates() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['templates'], queryFn: api.templates });
  const [editing, setEditing] = useState<string | null>(null);
  const canEdit = useCanEdit();

  return (
    <>
      <PageHead title="Templates" lead={<>The opening every call starts with: the AI disclosure, then the recording notice, per language and region. Arjun says it before anything else, on every call. <LockBadge /></>} />
      {q.isPending ? <Loading /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.data.items.length === 0 ? (
        <Empty icon="doc" title="No templates found" />
      ) : (
        <ul className="tpl-list">
          {[...q.data.items].sort((a, b) => order(a) - order(b) || a.region.localeCompare(b.region)).map(t => {
            const open = editing === t.id;
            const p = previewOpening(t.language, t);
            return (
              <li key={t.id} className="card tpl">
                <header className="tpl-head">
                  <div>
                    <h2 className="card-title"><span lang={t.language} className={scriptClass(t.language)}>{LANG[t.language].native}</span> <small>{LANG[t.language].name} · {t.region}</small></h2>
                    <p className="muted small">Version <span className="mono">v{t.version}</span> · updated {fmtDateTime(t.updatedAt)}{t.updatedBy ? ` by ${t.updatedBy}` : ''}</p>
                  </div>
                  {!open && canEdit && <button type="button" className="btn soft sm" onClick={() => setEditing(t.id)} aria-label={`Edit ${LANG[t.language].name} ${t.region} template`}><Icon name="edit" size={16} />Edit</button>}
                </header>
                {open ? (
                  <TemplateEditor template={t} onCancel={() => setEditing(null)}
                    onSave={async input => {
                      const saved = await api.updateTemplate(t.language, t.region, input);
                      qc.setQueryData(['templates'], (old: { items: Template[] } | undefined) => old && { items: old.items.map(x => (x.id === saved.id ? saved : x)) });
                      qc.invalidateQueries({ queryKey: ['audit'] });
                      toast(`${LANG[t.language].name} template saved as v${saved.version}`);
                      setEditing(null);
                    }} />
                ) : (
                  <div className="disclose compact">
                    <p className={`native ${scriptClass(t.language)}`} lang={t.language}>{p.text}</p>
                    {p.tr && <p className="tr" lang="en">{p.tr}</p>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
