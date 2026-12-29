import { useSearchParams } from 'react-router-dom';
import { Segmented } from '../components/Controls';
import { PageHead } from '../components/Layout';
import { SpamRegistry } from '../components/SpamRegistry';
import { SpamReports } from '../components/SpamReports';

type Tab = 'registry' | 'reports';

export function Spam() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'reports' ? 'reports' : 'registry';
  return (
    <>
      <PageHead title="Spam" lead="The shared registry decides which callers Arjun blocks. User reports land in the moderation queue."
        actions={<Segmented label="Spam section" value={tab} onChange={v => setParams(v === 'registry' ? {} : { tab: v })}
          options={[{ value: 'registry', label: 'Registry' }, { value: 'reports', label: 'Reports' }]} />} />
      {tab === 'registry' ? <SpamRegistry /> : <SpamReports />}
    </>
  );
}
