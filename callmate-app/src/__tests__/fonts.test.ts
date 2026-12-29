import { familyFor, matchWeight, scriptRuns } from '@/theme/fonts';

describe('script-aware fonts', () => {
  it('splits mixed text into script runs, keeping punctuation with its run', () => {
    expect(scriptRuns('Callmate-இலிருந்து பேசுகிறேன்.')).toEqual([
      { text: 'Callmate-', script: 'latin' },
      { text: 'இலிருந்து பேசுகிறேன்.', script: 'tamil' },
    ]);
    expect(scriptRuns('नमस्ते')).toEqual([{ text: 'नमस्ते', script: 'devanagari' }]);
    expect(scriptRuns('₹62, 6:30')).toEqual([{ text: '₹62, 6:30', script: 'latin' }]);
  });

  it('picks the Noto family per script and Sora/Inter/Mono for Latin', () => {
    expect(familyFor('display', 600)).toBe('Sora_600SemiBold');
    expect(familyFor('body', 400)).toBe('Inter_400Regular');
    expect(familyFor('mono', 600)).toBe('JetBrainsMono_500Medium');
    expect(familyFor('body', 600, 'tamil')).toBe('NotoSansTamil_600SemiBold');
    expect(familyFor('display', 600, 'telugu')).toBe('NotoSansTelugu_600SemiBold');
  });

  it('matches weights the way CSS does against the loaded set', () => {
    expect(matchWeight(500, [400, 600])).toBe(400);
    expect(matchWeight(400, [500, 600])).toBe(500);
    expect(matchWeight(700, [400, 600])).toBe(600);
    expect(familyFor('body', 500, 'tamil')).toBe('NotoSansTamil_400Regular');
  });
});
