import { LANGUAGES, toneForContact, type ContactCategory, type LangId, type ToneId, type TranscriptLine } from '@callmate/shared';
import { langFromCode } from '../../lib/lang-detect';
import { MockCallAgent } from '../mock/agent';
import { findPreset } from '../mock/presets';
import { SPOKEN, spokenFor } from '../mock/spoken';
import type {
  BusinessBriefContext, BusinessDraftInput, BusinessDraftResult, CallAgentProvider, CallOutcome,
  DetectedCallbackDraft, InstructionResponse, LiveTurnResult, OutboundSessionView, OutboundTask,
  Persona, PlanInput, ScreeningAction, ScreeningContext, ScreeningEnding, ScreeningKind,
  ScreeningReplyResult, ScreeningScript, ScreeningSessionView, ScriptLine,
} from '../types';
import { generateJsonWithLlm, type LlmConfig } from './llm-client';

const TONE_STYLE: Record<ToneId, string> = {
  family: 'Tone: SOFT, WARM, AFFECTIONATE, AND RESPECTFUL (calling family like Amma/Appa). Speak gently with warm personal care (e.g. in Tamil: "அம்மா", "சாப்டீங்களா", "பார்த்துக்கோங்கம்மா"; in Hindi: "मम्मी/पापा", "आराम से"). Never sound transactional or rushed.',
  friend: 'Tone: CASUAL, UPBEAT, ENERGETIC, AND BUDDY-LIKE (calling a close friend). Use lively friendly slang (e.g. in Tamil: "டேய் / மச்சான் / ப்ரோ", "சூப்பர் டா", "செம"; in Hindi: "यार / भाई", "बढ़िया"). Sound fun and relaxed.',
  work: 'Tone: CRISP, POLITE, AND NATURAL PROFESSIONAL (calling a colleague or office). Friendly yet efficient, respectful without being stiff.',
  business: 'Tone: NATURAL, POLITE, AND STREET-SMART NEUTRAL (calling a shop, clinic, restaurant, plumber, or local business). Friendly, concise, everyday local tone (e.g. in Tamil: "வணக்கம்ணா / சரிங்க / ஓகேங்க / தேங்க்ஸ்ங்க"; in Hindi: "भैया / जी / ठीक है").',
};

const LANG_NAME: Record<LangId, string> = Object.fromEntries(LANGUAGES.map(l => [l.id, `${l.name} (${l.native})`])) as Record<LangId, string>;

function formatBriefContext(brief?: BusinessBriefContext | null): string {
  if (!brief) return '';
  const items = brief.items.slice(0, 6).map(i => `- [${i.type}] ${i.title}${i.priceHint ? ` (${i.priceHint})` : ''}: ${i.content}`).join('\n');
  return `\nBusiness Brief (${brief.businessName} · ${brief.category} in ${brief.city}${brief.workingHours ? ` · Hours: ${brief.workingHours}` : ''}):\n${items}`;
}

/** Everyday phone speech per language, by example. Naming words to avoid made the model use them, so don't. */
const SPOKEN_STYLE: Record<LangId, string> = {
  ta: 'Speak everyday Chennai phone Tamil (பேச்சுத் தமிழ்), the way people actually talk, with common English words in Tamil script. Sound like: "ஆ, ஓகேங்க, சூப்பர்!", "டோலோ 650 ஸ்டாக் இருக்காங்க?", "ம்ம்… அப்போ ஏழு மணிக்குள்ள அனுப்பிடுவீங்களா?", "எவ்ளோ ஆகும்ங்க?", "சரிங்க, தேங்க்ஸ்ங்க!".',
  hi: 'Speak everyday Hinglish, the way people talk on the phone. Sound like: "अच्छा, ठीक है जी!", "भैया, स्टॉक में है क्या?", "हम्म… तो सात बजे तक हो जाएगा ना?", "कितने का पड़ेगा?", "ओके, थैंक यू जी!".',
  en: 'Speak warm, natural Indian phone English. Sound like: "Oh nice, okay!", "Hmm… so would seven work?", "And how much would that be?", "Great, thanks so much!".',
  te: 'Speak everyday phone Telugu with common English words in Telugu script. Sound like: "ఆ, ఓకే అండి, సూపర్!", "స్టాక్ ఉందా అండి?", "ఊఁ… అంటే ఏడు లోపు పంపిస్తారా?", "ఎంత అవుతుందండి?", "సరే అండి, థాంక్స్!".',
  ml: 'Speak everyday phone Malayalam with common English words in Malayalam script. Sound like: "ആ, ഓക്കേ, സൂപ്പർ!", "സ്റ്റോക്കുണ്ടോ?", "ഉം… അപ്പോ ഏഴ് മണിക്ക് മുന്നേ കിട്ടുമോ?", "എത്രയാകും?", "ശരി, താങ്ക്സ് കേട്ടോ!".',
  kn: 'Speak everyday phone Kannada with common English words in Kannada script. Sound like: "ಹಾಂ, ಓಕೆ, ಸೂಪರ್!", "ಸ್ಟಾಕ್ ಇದ್ಯಾ?", "ಹಾಂ… ಹಾಗಾದ್ರೆ ಏಳ್ ಗಂಟೆ ಒಳಗೆ ಕಳಿಸ್ತೀರಾ?", "ಎಷ್ಟಾಗುತ್ತೆ?", "ಸರಿ, ಥ್ಯಾಂಕ್ಸ್!".',
  bn: 'Speak everyday phone Bengali with common English words in Bengali script. Sound like: "আচ্ছা, দারুণ!", "স্টকে আছে তো?", "উম… তাহলে সাতটার মধ্যে হবে?", "কত পড়বে?", "ঠিক আছে, থ্যাংক ইউ!".',
  mr: 'Speak everyday phone Marathi with common English words in Devanagari. Sound like: "अच्छा, मस्त!", "स्टॉकमध्ये आहे का?", "अं… म्हणजे सातच्या आत होईल ना?", "किती होईल?", "ठीक आहे, थँक्स हं!".',
};

/** How to sound like a person without ever passing for one. Typed sounds are spoken by the voice engines. */
const HUMAN_DELIVERY = `React first to what they just said (a short "oh okay", "great", "hmm"), then say your one point. Ask one question at a time.
   Use a thinking sound with an ellipsis ("hmm…") only now and then, at most one per turn and not in every turn. Laugh lightly, typed as "haha" in the call's script, only if they joke or say something funny; never about health, money trouble, complaints or bad news. Never write tags, brackets or stage directions.
   You are an AI assistant. If they ask whether you are a person or a machine, say plainly that you are an AI assistant.`;

/**
 * Live AI Voice Agent backed by Sarvam AI (`sarvam-105b-conversations` + Bulbul TTS) and Google Gemini
 * (`gemini-3.5-flash-lite` / `gemini-3.8-flash`). Always preserves Callmate's non-negotiables:
 * - Line 0 is the server-rendered locked disclosure (`ScriptGuard` also enforces this downstream).
 * - Never invents unauthorized commitments beyond the user's goal.
 * - Falls back cleanly to `MockCallAgent` if an external API times out or matches an exact prototype preset.
 */
export class SarvamGeminiCallAgent implements CallAgentProvider {
  readonly name = 'sarvam-gemini';
  private readonly fallback = new MockCallAgent();

  constructor(private readonly cfg: LlmConfig) {}

  plan(input: PlanInput): string[] {
    return this.fallback.plan(input);
  }

  async planAsync(input: PlanInput): Promise<string[]> {
    const preset = input.contact && findPreset(input.contact.phone, input.goal, input.persona, input.language);
    if (preset) return preset.plan(input.persona);

    const res = await generateJsonWithLlm<{ plan: string[] }>(
      this.cfg,
      'You are Callmate, an Indian personal phone calling assistant. Break the user goal into 2 to 4 short, clear questions or checklist items (in English, max 10 words each) that the assistant will ask on the call. Return strict JSON: {"plan": ["...", "..."]}',
      `User: ${input.persona.userName}\nAssistant: ${input.persona.assistant}\nRecipient: ${input.contact?.name ?? 'Recipient'}\nGoal: ${input.goal}`,
    );
    const items = res?.plan?.map(s => String(s).trim()).filter(Boolean).slice(0, 4);
    return items && items.length > 0 ? items : this.fallback.plan(input);
  }

  outboundScript(task: OutboundTask): ScriptLine[] {
    return this.fallback.outboundScript(task);
  }

  async outboundScriptAsync(task: OutboundTask): Promise<ScriptLine[]> {
    const langLabel = LANG_NAME[task.language] ?? 'English';
    const styleGuide = SPOKEN_STYLE[task.language] ?? SPOKEN_STYLE.en;
    const toneGuide = TONE_STYLE[toneForContact(task.contact.name, task.contact.tag, { category: task.contact.category, tone: task.contact.tone })];
    const memoryBlock = task.contact.memories?.length
      ? `\nSaved contact context for ${task.contact.name}:\n${task.contact.memories.map(m => `- ${m}`).join('\n')}`
      : '';
    const briefBlock = formatBriefContext(task.businessBrief);
    const needTranslation = task.language !== 'en';
    const openingLine: ScriptLine = {
      who: 'cm',
      text: task.opening.text,
      ...(task.opening.tr ? { tr: task.opening.tr } : {}),
    };

    const res = await generateJsonWithLlm<{ lines: ScriptLine[] }>(
      this.cfg,
      `You generate realistic, natural Indian phone call dialogues in ${langLabel}.
Rules:
1. Line 0 is ALREADY provided (the mandatory AI disclosure). Generate ONLY the lines AFTER Line 0.
2. Speakers are "them" (${task.contact.name}${task.contact.tag ? `, relation/category: ${task.contact.tag}` : ''}) and "cm" (${task.persona.assistant}, ${task.persona.userName}'s AI assistant).
3. ${styleGuide}
   ${toneGuide}
   Keep ${task.persona.assistant}'s turns to one short sentence, matching the relationship tone above. ${HUMAN_DELIVERY}
4. Address each plan item in order (0 to ${task.plan.length - 1}).
   - When "cm" asks about plan item k, include "ask": k on that line.
   - When "them" answers plan item k, include "goals": [[k, "Short 2-4 word English outcome"]] on that line.
5. Write all "text" fields strictly in the native script of ${langLabel} (write even English loanwords phonetically in ${langLabel} script so TTS pronounces them smoothly, e.g. "டோலோ 650", "அண்ணா நகர்", "தேங்க்ஸ்", "டெலிவரி", "ஓகேங்க"). ${needTranslation ? 'Include an accurate PURE ENGLISH translation in "tr" on every line (never mix native script into "tr").' : 'Omit "tr".'}
6. End with a warm, natural spoken thank-you and goodbye from "cm".
Return strict JSON: {"lines": [{"who": "them"|"cm", "text": "...", "tr": "...", "ask": 0, "goals": [[0, "..."]]}]}`,
      `User: ${task.persona.userName}
Assistant: ${task.persona.assistant}
Recipient: ${task.contact.name} (${task.contact.phone})
Language: ${langLabel}
Locked Opening (already spoken at Line 0): ${task.opening.text}
Overall Goal: ${task.goal}
Plan Checklist:
${task.plan.map((p, i) => `${i}: ${p}`).join('\n')}${memoryBlock}${briefBlock}`,
    );

    if (res?.lines && Array.isArray(res.lines) && res.lines.length >= 2) {
      const cleaned: ScriptLine[] = [openingLine];
      for (const l of res.lines) {
        if ((l.who === 'cm' || l.who === 'them') && typeof l.text === 'string' && l.text.trim()) {
          cleaned.push({
            who: l.who,
            text: l.text.trim(),
            ...(needTranslation && l.tr ? { tr: String(l.tr).trim() } : {}),
            ...(typeof l.ask === 'number' ? { ask: l.ask } : {}),
            ...(Array.isArray(l.goals) ? { goals: l.goals } : {}),
          });
        }
      }
      if (cleaned.length >= 3) return cleaned;
    }
    return this.fallback.outboundScript(task);
  }

  respondToInstruction(session: OutboundSessionView, text: string): InstructionResponse {
    return this.fallback.respondToInstruction(session, text);
  }

  async respondToInstructionAsync(session: OutboundSessionView, text: string): Promise<InstructionResponse> {
    const { task } = session;
    const langLabel = LANG_NAME[task.language] ?? 'English';
    const styleGuide = SPOKEN_STYLE[task.language] ?? SPOKEN_STYLE.en;
    const toneGuide = TONE_STYLE[toneForContact(task.contact.name, task.contact.tag, { category: task.contact.category, tone: task.contact.tone })];
    const memoryBlock = task.contact.memories?.length
      ? `\nSaved contact context for ${task.contact.name}:\n${task.contact.memories.map(m => `- ${m}`).join('\n')}`
      : '';
    const briefBlock = formatBriefContext(task.businessBrief);
    const needTranslation = task.language !== 'en';
    const wrapUp = /\b(wrap( it)? up|end|hang up|stop)\b/i.test(text);

    const res = await generateJsonWithLlm<{ lines: { who: 'cm' | 'them'; text: string; tr?: string }[]; replaceRest?: boolean }>(
      this.cfg,
      `You are ${task.persona.assistant}, ${task.persona.userName}'s AI assistant currently on a live phone call with ${task.contact.name}${task.contact.tag ? ` (${task.contact.tag})` : ''} in ${langLabel}.
${styleGuide}
${toneGuide}
${HUMAN_DELIVERY}
${task.persona.userName} just sent you a live mid-call instruction: "${text}".
Generate 1 or 2 natural, colloquial spoken dialogue lines in ${langLabel} script working this instruction into the conversation${needTranslation ? ' with English translation in "tr"' : ''}.
Return strict JSON: {"lines": [{"who": "cm", "text": "...", "tr": "..."}, {"who": "them", "text": "...", "tr": "..."}], "replaceRest": ${wrapUp}}`,
      `Goal: ${task.goal}\nInstruction from ${task.persona.userName}: ${text}${memoryBlock}${briefBlock}`,
    );
    if (res?.lines?.length) {
      return {
        lines: res.lines.map(l => ({
          who: l.who === 'them' ? 'them' : 'cm',
          text: String(l.text).trim(),
          ...(needTranslation && l.tr ? { tr: String(l.tr).trim() } : {}),
        })),
        replaceRest: Boolean(res.replaceRest ?? wrapUp),
      };
    }
    return this.fallback.respondToInstruction(session, text);
  }

  async nextLiveTurn(session: OutboundSessionView, callerSpeech: string, pendingInstruction?: string | null): Promise<LiveTurnResult> {
    const { task } = session;
    const langLabel = LANG_NAME[task.language] ?? 'English';
    const styleGuide = SPOKEN_STYLE[task.language] ?? SPOKEN_STYLE.en;
    const toneGuide = TONE_STYLE[toneForContact(task.contact.name, task.contact.tag, { category: task.contact.category, tone: task.contact.tone })];
    const memoryBlock = task.contact.memories?.length
      ? `\nSaved contact context for ${task.contact.name}:\n${task.contact.memories.map(m => `- ${m}`).join('\n')}`
      : '';
    const briefBlock = formatBriefContext(task.businessBrief);
    const needTranslation = task.language !== 'en';
    const unanswered = task.plan
      .map((label, idx) => ({ idx, label, result: session.results[idx] }))
      .filter(g => !g.result);

    const res = await generateJsonWithLlm<LiveTurnResult & { detectedLanguage?: string }>(
      this.cfg,
      `You are ${task.persona.assistant}, ${task.persona.userName}'s AI calling assistant on a live phone call with ${task.contact.name}${task.contact.tag ? ` (${task.contact.tag})` : ''} in ${langLabel}.
Rules:
1. ${styleGuide}
   ${toneGuide}
   Keep "replyText" to 1-2 short spoken sentences, written in ${langLabel} script only (English words too, spelled the way they sound). ${HUMAN_DELIVERY}
2. Never repeat the opening disclosure (it was already spoken).
3. Check if ${task.contact.name}'s latest speech answered any items in the Plan Checklist. Put newly answered items in "answeredGoals": [[index, "Short 2-5 word English summary"]].
4. If there is a mid-call instruction from ${task.persona.userName}, ask it now. Otherwise ask the next unanswered plan item (and set "askingGoalIndex" to its index).
5. If all plan items are answered, thank ${task.contact.name} warmly in ${langLabel} slang and set "done": true.
6. If ${task.contact.name} asked never to be called again, apologise politely, set "optOut": true and "done": true.
7. Detect the language ${task.contact.name} spoke in "Latest speech" and set "detectedLanguage" to one of: en, ta, hi, te, ml, kn, bn, mr.
${needTranslation ? '8. Put a PURE ENGLISH translation in "replyTranslation" (never mix native script into "replyTranslation").' : ''}
Return strict JSON: {"replyText": "...", "replyTranslation": "...", "detectedLanguage": "${task.language}", "askingGoalIndex": 0, "answeredGoals": [[0, "..."]], "done": false, "optOut": false}`,
      `Overall Goal: ${task.goal}
Plan Checklist:
${task.plan.map((p, i) => `${i}: ${p} -> ${session.results[i] ?? 'PENDING'}`).join('\n')}${memoryBlock}${briefBlock}
${pendingInstruction ? `Urgent instruction from ${task.persona.userName}: ${pendingInstruction}\n` : ''}
Transcript so far:
${session.lines.map(l => `${l.who === 'cm' ? task.persona.assistant : task.contact.name}: ${l.text}`).join('\n')}
Latest speech from ${task.contact.name}: "${callerSpeech}"`,
    );

    if (res?.replyText) {
      const detectedLanguage = langFromCode(res.detectedLanguage) ?? undefined;
      const { replyTranslation, ...turn } = res;
      return {
        ...turn,
        ...(needTranslation && replyTranslation ? { replyTranslation } : {}),
        ...(detectedLanguage ? { detectedLanguage } : {}),
      };
    }
    const you = task.persona.userName;
    const copy = spokenFor(task.language);
    const nextGoal = unanswered[0];
    if (!nextGoal) {
      return {
        replyText: copy.wrapUp(you),
        ...(needTranslation ? { replyTranslation: SPOKEN.en.wrapUp(you) } : {}),
        done: true,
      };
    }
    const item = nextGoal.label.trim().replace(/[.?!]+$/, '');
    return {
      replyText: copy.check(you, item),
      ...(needTranslation ? { replyTranslation: SPOKEN.en.check(you, item) } : {}),
      askingGoalIndex: nextGoal.idx,
      done: false,
    };
  }

  takeoverLine(persona: Persona, lang?: LangId): ScriptLine {
    return this.fallback.takeoverLine(persona, lang);
  }

  screeningScript(kind: ScreeningKind, ctx: ScreeningContext): ScreeningScript {
    return this.fallback.screeningScript(kind, ctx);
  }

  replyLines(session: ScreeningSessionView, reply: { key?: string; text?: string }): ScreeningReplyResult {
    return this.fallback.replyLines(session, reply);
  }

  async replyLinesAsync(session: ScreeningSessionView, reply: { key?: string; text?: string }): Promise<ScreeningReplyResult> {
    const lang = session.context.language ?? session.script.caller.language;
    const typed = (reply.text ?? '').trim();
    if (!typed || lang === 'en') return this.fallback.replyLines(session, reply);

    const langLabel = LANG_NAME[lang] ?? 'English';
    const styleGuide = SPOKEN_STYLE[lang] ?? SPOKEN_STYLE.en;
    const { persona } = session.context;
    const callerName = session.script.intent?.callerName ?? 'Ravi';
    const res = await generateJsonWithLlm<{ relayText: string; relayTr: string; callerText: string; callerTr: string }>(
      this.cfg,
      `You generate 2 short phone call lines in ${langLabel} when ${persona.assistant} relays ${persona.userName}'s reply to ${callerName} (a screened caller).
${styleGuide}
Write "relayText" and "callerText" strictly in ${langLabel} script, with pure English translations in "relayTr" and "callerTr".
Return strict JSON: {"relayText": "...", "relayTr": "...", "callerText": "...", "callerTr": "..."}`,
      `Caller: ${callerName}\nUser reply to relay: "${typed}"`,
    );
    if (res?.relayText && res?.callerText) {
      return {
        lines: [
          { who: 'cm', text: res.relayText.trim(), tr: (res.relayTr || `Ravi, ${persona.userName} says: ${typed}`).trim() },
          { who: 'them', name: callerName, text: res.callerText.trim(), tr: (res.callerTr || 'Okay, got it.').trim() },
        ],
        label: typed,
      };
    }
    return this.fallback.replyLines(session, reply);
  }

  screeningAction(session: ScreeningSessionView, action: ScreeningAction): ScriptLine[] {
    return this.fallback.screeningAction(session, action);
  }

  detectCallbacks(input: {
    lines: TranscriptLine[];
    summary: string;
    callerName: string;
    callerPhone: string;
    language: LangId;
    now?: Date;
  }): DetectedCallbackDraft[] {
    return this.fallback.detectCallbacks(input);
  }

  extractMemories(input: {
    lines: TranscriptLine[];
    summary: string;
    points: { label: string; value: string }[];
    contactName: string;
    contactCategory?: ContactCategory;
    existingFacts?: string[];
  }): string[] {
    return this.fallback.extractMemories(input);
  }

  generateBusinessBrief(input: BusinessDraftInput): BusinessDraftResult {
    return this.fallback.generateBusinessBrief(input);
  }

  summarise(s: { kind: 'outbound'; view: OutboundSessionView } | { kind: 'screening'; view: ScreeningSessionView; ending: ScreeningEnding }): CallOutcome {
    return this.fallback.summarise(s);
  }

  async summariseAsync(s: { kind: 'outbound'; view: OutboundSessionView } | { kind: 'screening'; view: ScreeningSessionView; ending: ScreeningEnding }): Promise<CallOutcome> {
    if (s.kind === 'screening') return this.fallback.summarise(s);
    const v = s.view;
    if (!v.connected || v.lines.length < 2) return this.fallback.summarise(s);
    const preset = findPreset(v.task.contact.phone, v.task.goal, v.task.persona, v.task.language);
    if (preset && v.ending === 'done') return this.fallback.summarise(s);

    const res = await generateJsonWithLlm<CallOutcome>(
      this.cfg,
      `Summarise this phone call placed by ${v.task.persona.assistant} on behalf of ${v.task.persona.userName}.
Return strict JSON:
{
  "summary": "1-2 concise sentences in English summarizing the outcome",
  "points": [{"label": "Short label", "value": "Short answer"}],
  "followUps": ["1-2 actionable follow-up reminders"],
  "optOut": false
}`,
      `Recipient: ${v.task.contact.name}
Goal: ${v.task.goal}
Plan & Results:
${v.task.plan.map((p, i) => `- ${p}: ${v.results[i] ?? 'Not answered'}`).join('\n')}
Transcript:
${v.lines.map(l => `${l.name}: ${l.text}${l.tr ? ` (${l.tr})` : ''}`).join('\n')}`,
    );
    if (res?.summary && Array.isArray(res.points)) {
      return {
        summary: String(res.summary).trim(),
        points: v.task.plan.map((label, i) => ({
          label,
          value: v.results[i] || res.points[i]?.value || 'Answered on call',
        })),
        followUps: Array.isArray(res.followUps) ? res.followUps.map(String).slice(0, 3) : [],
        optOut: Boolean(res.optOut),
      };
    }
    return this.fallback.summarise(s);
  }
}
