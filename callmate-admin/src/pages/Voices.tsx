import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LANG, LANG_IDS, PLAN_BY_ID, VOICE_IDS, voiceInfo, type LangId } from '@callmate/shared';
import { Switch } from '../components/Controls';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/Layout';
import { ErrorState, Loading } from '../components/States';
import { useToast } from '../components/Toast';
import { api, errorMessage, type LanguageConfig, type VoiceConfig } from '../lib/api';
import { useCanEdit } from '../lib/auth';
import { scriptClass } from '../lib/scripts';

export function Voices() {
  return (
    <>
      <PageHead title="Voices & languages" lead="What users can pick. Changes apply to new calls; calls already in progress keep their voice and language." />
      <div className="two-col">
        <VoicesCard />
        <LanguagesCard />
      </div>
    </>
  );
}

function VoicesCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const canEdit = useCanEdit();
  const q = useQuery({ queryKey: ['voices'], queryFn: api.voices });
  const m = useMutation({
    mutationFn: (v: { id: VoiceConfig['id']; body: { enabled?: boolean; languages?: LangId[] } }) => api.patchVoice(v.id, v.body),
    onSuccess: saved => {
      qc.setQueryData(['voices'], (old: { items: VoiceConfig[] } | undefined) => old && { items: old.items.map(x => (x.id === saved.id ? saved : x)) });
      qc.invalidateQueries({ queryKey: ['audit'] });
      toast(`${saved.name} updated`, { icon: 'vol' });
    },
    onError: e => toast(errorMessage(e), { icon: 'alert', tone: 'danger' }),
  });

  return (
    <section className="card" aria-labelledby="h-voices">
      <h2 id="h-voices" className="card-title">Voices</h2>
      {q.isPending ? <Loading /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <ul className="cfg-list">
          {[...q.data.items].sort((a, b) => VOICE_IDS.indexOf(a.id) - VOICE_IDS.indexOf(b.id)).map(v => {
            const meta = voiceInfo(v.id);
            const tierLabel = PLAN_BY_ID[meta.minPlan].name;
            return (
            <li key={v.id} className="cfg">
              <div className="cfg-row">
                <span className="vc-av" aria-hidden="true"><Icon name="vol" /></span>
                <span className="sr-t">
                  <b>{v.name}</b>
                  <small>{v.desc} · {meta.gender === 'female' ? 'Female' : 'Male'} · {meta.minPlan === 'starter' ? 'Starter+' : `${tierLabel}+`}</small>
                </span>
                <Switch label={`${v.name} enabled`} checked={v.enabled} disabled={!canEdit || m.isPending} onChange={enabled => m.mutate({ id: v.id, body: { enabled } })} />
              </div>
              <fieldset className="lang-checks" disabled={!canEdit || !v.enabled || m.isPending}>
                <legend className="field-label">Speaks</legend>
                {LANG_IDS.map(l => {
                  const on = v.languages.includes(l);
                  return (
                    <button key={l} type="button" className="sel" aria-pressed={on}
                      onClick={() => {
                        const next = on ? v.languages.filter(x => x !== l) : [...v.languages, l];
                        if (!next.length) { toast('A voice needs at least one language', { icon: 'globe' }); return; }
                        m.mutate({ id: v.id, body: { languages: LANG_IDS.filter(x => next.includes(x)) } });
                      }}>
                      <span lang={l} className={scriptClass(l)}>{LANG[l].native}</span>
                    </button>
                  );
                })}
              </fieldset>
            </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function LanguagesCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const canEdit = useCanEdit();
  const q = useQuery({ queryKey: ['languages'], queryFn: api.languages });
  const m = useMutation({
    mutationFn: (v: { id: LangId; body: { enabled?: boolean; outboundEnabled?: boolean } }) => api.patchLanguage(v.id, v.body),
    onSuccess: saved => {
      qc.setQueryData(['languages'], (old: { items: LanguageConfig[] } | undefined) => old && { items: old.items.map(x => (x.id === saved.id ? saved : x)) });
      qc.invalidateQueries({ queryKey: ['audit'] });
      toast(`${saved.name} updated`, { icon: 'globe' });
    },
    onError: e => toast(errorMessage(e), { icon: 'alert', tone: 'danger' }),
  });

  return (
    <section className="card" aria-labelledby="h-langs">
      <h2 id="h-langs" className="card-title">Languages</h2>
      {q.isPending ? <Loading /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <table className="table compact">
          <thead><tr><th>Language</th><th>Available</th><th>Outbound calls</th></tr></thead>
          <tbody>
            {[...q.data.items].sort((a, b) => LANG_IDS.indexOf(a.id) - LANG_IDS.indexOf(b.id)).map(l => (
              <tr key={l.id}>
                <td><span lang={l.id} className={`lang-native ${scriptClass(l.id)}`}>{l.native}</span> <span className="muted">{l.name}</span></td>
                <td><Switch label={`${l.name} available`} checked={l.enabled} disabled={!canEdit || m.isPending} onChange={enabled => m.mutate({ id: l.id, body: { enabled } })} /></td>
                <td><Switch label={`${l.name} outbound calls`} checked={l.outboundEnabled} disabled={!canEdit || m.isPending || !l.enabled} onChange={outboundEnabled => m.mutate({ id: l.id, body: { outboundEnabled } })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="muted small">Screening works in every available language. Outbound lets the assistant place calls in it.</p>
    </section>
  );
}
