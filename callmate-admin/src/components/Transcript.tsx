import { fmtDuration, voiceName, type LangId } from '@callmate/shared';
import type { Transcript as TranscriptData } from '../lib/api';
import { scriptClass } from '../lib/scripts';

/** Transcript bubbles: assistant on marigold-soft, the other person on surface, translations under each line. */
export function Transcript({ data, assistant = voiceName('diya') }: { data: TranscriptData; assistant?: string }) {
  if (!data.lines.length) return <p className="muted">This transcript has no lines (it may have been purged by retention).</p>;
  return (
    <ol className="txl" aria-label="Transcript">
      {data.lines.map((l, i) => {
        if (l.who === 'sys') return <li key={i} className="bub sys">{l.text}</li>;
        const who = l.who === 'cm' ? (l.name ?? assistant) : l.who === 'you' ? (l.name ?? 'User') : (l.name ?? 'Caller');
        const lang: LangId = data.language;
        return (
          <li key={i} className={`bub ${l.who === 'cm' ? 'cm' : l.who === 'you' ? 'you' : 'them'}`}>
            <span className="who">{who}{l.atSec !== undefined && <span className="at"> · {fmtDuration(l.atSec)}</span>}</span>
            <span className={`txt ${scriptClass(lang)}`} lang={lang}>{l.text}</span>
            {l.tr && <span className="tr" lang="en">{l.tr}</span>}
          </li>
        );
      })}
    </ol>
  );
}
