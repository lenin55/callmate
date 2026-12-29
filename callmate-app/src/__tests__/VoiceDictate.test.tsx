import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ReplyInput } from '@/features/live/LiveScreen';
import { LayerProvider } from '@/layer/LayerProvider';
import { langFromBcp47 } from '@/lib/voice';

jest.mock('@/lib/voice', () => {
  const actual = jest.requireActual('@/lib/voice');
  const React = require('react');
  return {
    ...actual,
    useVoiceDictation: (opts: { onTranscript: (t: string) => void }) => {
      const [state, setState] = React.useState('idle');
      return {
        state,
        supported: true,
        cancel: jest.fn(),
        toggle: async () => {
          if (state === 'idle') {
            setState('recording');
          } else {
            setState('idle');
            opts.onTranscript('Ask if morning slot is free');
          }
        },
      };
    },
  };
});

function ReplyHarness() {
  const [v, setV] = useState('Book appointment.');
  return <ReplyInput value={v} onChange={setV} onSubmit={jest.fn()} placeholder="Type" label="Instruction" sendLabel="Send" />;
}

describe('voice dictation', () => {
  it('maps BCP-47 codes to supported LangId values', () => {
    expect(langFromBcp47('ta-IN')).toBe('ta');
    expect(langFromBcp47('en-US')).toBe('en');
    expect(langFromBcp47('fr-FR')).toBeUndefined();
    expect(langFromBcp47(null)).toBeUndefined();
  });

  it('dictates an instruction into ReplyInput', async () => {
    await render(<LayerProvider><ReplyHarness /></LayerProvider>);

    const mic = screen.getByTestId('reply-mic');
    await fireEvent.press(mic);
    expect(screen.getByPlaceholderText('Listening… tap mic to stop')).toBeTruthy();

    await fireEvent.press(mic);
    expect(screen.getByTestId('reply-input').props.value).toBe('Book appointment. Ask if morning slot is free');
  });
});
