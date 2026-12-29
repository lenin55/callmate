/**
 * The prototype's scripted outbound conversations (prototype/index.html, PRESETS), copied verbatim.
 * The prototype hard-codes "Lenin" and "Kavya"; here they come from the persona so any user hears
 * their own name. Line 0 is always the rendered opening (the locked template), never a literal.
 */
import { TA_FORMAL_POSSESSIVE, type LangId, type RenderedOpening } from '@callmate/shared';
import type { Persona, ScriptLine } from '../types';

export interface Preset {
  /** E.164 number of the prototype contact this preset belongs to. */
  number: string;
  language: LangId;
  goal: (p: Persona) => string;
  plan: (p: Persona) => string[];
  script: (p: Persona, opening: RenderedOpening) => ScriptLine[];
  summary: string;
  followUps: string[];
}

const TA_VIRAMA = '்';

/** The user's name in Tamil script, from their Tamil possessive reference ("லெனின் அவர்களின்" → "லெனின்"). */
export function tamilName(p: Persona): string {
  const ref = p.nativeRefs?.ta;
  return ref?.endsWith(TA_FORMAL_POSSESSIVE) ? ref.slice(0, -TA_FORMAL_POSSESSIVE.length) : p.userName;
}

/** Spoken Tamil "to <name>" (-கிட்ட): "லெனின்" → "லெனின்கிட்ட", "Lenin" → "Lenin-கிட்ட". */
export function tamilLocative(name: string): string {
  return name.endsWith(TA_VIRAMA) ? `${name}கிட்ட` : `${name}-கிட்ட`;
}

const openingLine = (o: RenderedOpening): ScriptLine => ({ who: 'cm', text: o.text, ...(o.tr ? { tr: o.tr } : {}) });

export const PRESETS: Record<'ganesh' | 'spice' | 'amma', Preset> = {
  ganesh: {
    number: '+914424913307',
    language: 'ta',
    goal: () => 'Ask if Dolo 650 is in stock, whether they can deliver to Anna Nagar before 7 PM, and the price.',
    plan: () => ['Dolo 650 in stock?', 'Delivery before 7 PM?', 'Price and payment'],
    script: (p, o) => [
      openingLine(o),
      { who: 'them', text: 'சொல்லுங்க, என்ன வேணும்?', tr: 'Go ahead, what do you need?' },
      { who: 'cm', text: 'டோலோ 650 ஸ்டாக் இருக்காங்க?', tr: 'Do you have Dolo 650 tablets in stock?', ask: 0 },
      { who: 'them', text: 'இருக்கு, ரெண்டு ஸ்ட்ரிப் இருக்கு.', tr: 'Yes, we have two strips.', goals: [[0, '2 strips in stock']] },
      { who: 'cm', text: 'ஓ சூப்பர்ங்க. அண்ணா நகருக்கு சாயங்காலம் ஏழு மணிக்குள்ள டெலிவரி பண்ண முடியுமா?', tr: 'Oh, great. Can you deliver to Anna Nagar before 7 PM?', ask: 1 },
      { who: 'them', text: 'ஆறரை மணிக்குள்ள அனுப்பிடலாம். மொத்தம் 62 ரூபாய், கேஷ் ஆன் டெலிவரி.', tr: 'We can send it by 6:30. ₹62 in total, cash on delivery.', goals: [[1, 'By 6:30 PM'], [2, '₹62, cash on delivery']] },
      { who: 'cm', text: `ஓகேங்க, ரொம்ப தேங்க்ஸ்! நான் ${tamilLocative(tamilName(p))} சொல்லிடுறேன்.`, tr: `Great, thank you! I'll let ${p.userName} know.` },
    ],
    summary: 'Dolo 650 in stock. Delivery by 6:30 PM, ₹62 cash on delivery.',
    followUps: ['Remind me at 6:15 PM', 'Keep ₹62 ready for cash on delivery'],
  },
  spice: {
    number: '+914442107781',
    language: 'en',
    goal: p => `Book a table for 4 this Saturday at 8 PM under ${p.userName}. Anything up to 9 PM is fine.`,
    plan: p => ['Saturday, 8 PM', `Table for 4 under ${p.userName}`, 'Up to 9 PM is fine'],
    script: (p, o) => [
      { who: 'cm', text: `${o.text} I'd like to book a table.` },
      { who: 'them', text: 'Sure. For which day?' },
      { who: 'cm', text: `This Saturday at 8 PM, for four people, under the name ${p.userName}.`, ask: 0 },
      { who: 'them', text: "8 is full, I'm afraid. I can do 8:30, by the window.", goals: [[0, '8:30 PM (8 was full)'], [2, '8:30 is within limit']] },
      { who: 'cm', text: '8:30 works. Please go ahead and book it.', ask: 1 },
      { who: 'them', text: `Done. Table for four, Saturday 8:30, under ${p.userName}.`, goals: [[1, 'Confirmed for 4']] },
      { who: 'cm', text: 'Thank you, have a good evening!' },
    ],
    summary: 'Table for 4 booked for Saturday at 8:30 PM. 8 PM was full.',
    followUps: ['Add to calendar · Sat 8:30 PM', 'Remind me Saturday at 7:30 PM'],
  },
  amma: {
    number: '+919840011223',
    language: 'ta',
    goal: () => "Remind Amma about Thursday's 11 AM clinic appointment and ask if she needs a ride.",
    plan: () => ['Thursday 11 AM clinic', 'Does she need a ride?'],
    script: (p, o) => [
      openingLine(o),
      { who: 'them', text: 'சொல்லுமா.', tr: 'Tell me.' },
      { who: 'cm', text: 'வியாழக்கிழமை காலைல பதினோரு மணிக்கு கிளினிக் அப்பாயின்ட்மென்ட் இருக்கும்மா. கூட்டிட்டு போக கார் வேணுமா?', tr: 'You have a clinic appointment on Thursday at 11 AM. Do you need a car to take you?', ask: 0 },
      { who: 'them', text: 'ஆமா, பத்தரை மணிக்கு கார் அனுப்பச் சொல்லு.', tr: 'Yes, ask him to send a car at 10:30.', goals: [[0, 'She knows'], [1, 'Yes, pick-up at 10:30 AM']] },
      { who: 'cm', text: `சரிம்மா, நான் ${tamilLocative(tamilName(p))} சொல்லிடுறேன்.`, tr: `Okay Amma, I'll tell ${p.userName}.` },
    ],
    summary: 'Amma knows about Thursday. She needs a car at 10:30 AM.',
    followUps: ['Book a cab · Thu 10:30 AM', 'Remind me Wednesday night'],
  },
};

/**
 * The preset for this contact + goal (+ language), like the prototype's `buildTask()`: only an exact
 * match replays the scripted conversation; anything else gets the generic script.
 */
export function findPreset(contactNumber: string, goal: string, persona: Persona, language?: LangId): Preset | null {
  const preset = Object.values(PRESETS).find(p => p.number === contactNumber);
  if (!preset || goal.trim() !== preset.goal(persona)) return null;
  if (language && language !== preset.language) return null;
  return preset;
}
