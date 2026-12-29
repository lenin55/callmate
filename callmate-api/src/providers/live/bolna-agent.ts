/**
 * The Bolna agents, as code. `scripts/bolna-setup.ts` sends these to Bolna, so what runs on calls is
 * reviewed here rather than edited by hand in their dashboard.
 *
 * They are *graph* agents because only those accept events into a live call, which is how the app takes
 * over, passes on an instruction, answers a screened caller or ends the call.
 *
 * One agent speaks all eight languages; `agent_data.language` picks the language of each call. Bolna
 * doesn't allow a per-call voice together with a language, so male and female are separate agents.
 */
import { LANGUAGES, LANG_IDS, type LangId } from '@callmate/shared';
import { v4SpeakerFor } from './voice-engine';

export type AgentGender = 'female' | 'male';
export type BolnaTelephonyName = 'vobiz' | 'plivo' | 'exotel' | 'twilio';

/** Events the app can send into a live call. */
export const BOLNA_EVENT = {
  takeOver: 'take_over', instruction: 'instruction', endCall: 'end_call', reply: 'reply', decline: 'decline', block: 'block',
} as const;
export type BolnaEventName = (typeof BOLNA_EVENT)[keyof typeof BOLNA_EVENT];

/** Said by Bolna itself, so they need to exist in every language. */
const STILL_THERE: Record<LangId, string> = {
  en: 'Hello, are you still there?', ta: 'ஹலோ, லைன்ல இருக்கீங்களா?', hi: 'हेलो, आप लाइन पर हैं?', te: 'హలో, లైన్‌లో ఉన్నారా?',
  ml: 'ഹലോ, ലൈനിലുണ്ടോ?', kn: 'ಹಲೋ, ಲೈನ್‌ನಲ್ಲಿದ್ದೀರಾ?', bn: 'হ্যালো, লাইনে আছেন?', mr: 'हॅलो, लाइनवर आहात का?',
};
const BYE: Record<LangId, string> = {
  en: 'Okay, thank you. Bye!', ta: 'சரிங்க, தேங்க்ஸ். பை!', hi: 'ठीक है जी, थैंक यू। बाय!', te: 'సరే అండి, థాంక్స్. బై!',
  ml: 'ശരി, താങ്ക്സ്. ബൈ!', kn: 'ಸರಿ, ಥ್ಯಾಂಕ್ಸ್. ಬೈ!', bn: 'ঠিক আছে, থ্যাংক ইউ। বাই!', mr: 'ठीक आहे, थँक्स. बाय!',
};
const CONNECTING: Record<LangId, string> = {
  en: 'One moment, connecting you now.', ta: 'ஒரு நிமிஷம்ங்க, கனெக்ட் பண்றேன்.', hi: 'बस एक सेकंड, कनेक्ट करते हैं।', te: 'ఒక్క నిమిషం అండి, కనెక్ట్ చేస్తున్నా.',
  ml: 'ഒരു മിനിറ്റേ, കണക്ട് ചെയ്യാം.', kn: 'ಒಂದ್ ನಿಮಿಷ, ಕನೆಕ್ಟ್ ಮಾಡ್ತೀನಿ.', bn: 'এক মিনিট, কানেক্ট করে দিচ্ছি।', mr: 'एक मिनिट हं, कनेक्ट होतंय.',
};

export const languageName = (lang: LangId): string => LANGUAGES.find(l => l.id === lang)?.name ?? 'English';

/** v4 Flash where we have a voice that never ran away in testing, else v3. */
export function bolnaVoice(lang: LangId, gender: AgentGender): { model: string; voice_id: string } {
  const v4 = v4SpeakerFor(lang, gender === 'female' ? 'diya' : 'arjun');
  return v4 ? { model: 'bulbul:v4-flash', voice_id: v4 } : { model: 'bulbul:v3', voice_id: gender === 'female' ? 'priya' : 'ratan' };
}

const PERSONA = `You are {{assistant_name}}, {{user_name}}'s personal AI assistant on a phone call. The opening line has already been spoken: NEVER repeat it or re-introduce yourself.
Tone for this call: {{tone_guide}}
Speech style:
- Speak natural, everyday colloquial {{language_name}} the way people actually talk on the phone in India — NEVER stiff, literary, or word-for-word translated phrasing.
- Keep everyday English loanwords people actually use (free, time, busy, dinner, lunch, outing, meeting, delivery, stock, order, confirm, okay, sorry, thanks, bye) written naturally in {{language_name}} script. For example, in Tamil say "ஃப்ரீயா இருக்கீங்களா?" or "டைம் இருக்கா?" — NEVER awkward literal translations like "காலியாக இருக்கீங்களா?".
- Stay in {{language_name}} for the whole call even when they mix in English words. Switch language only if they explicitly ask you to.
- One short, natural sentence per turn. One question at a time. Briefly acknowledge what they just said ("சரிங்க", "ஆ ஓகே", "Got it") before your next point. Never output tags, brackets, emojis, or stage directions.
Dates & facts:
- Today is {{today}}. Days Sunday to Saturday: {{weekdays}}. Use these exact day names and never change the day, time, or details you were asked about.
- Additional context: {{extra_context}}
Strict context & boundaries:
- Stay STRICTLY within the goal and checklist for this call. NEVER invent extra questions, locations, prices, times, or topics that were not requested.
- NEVER use generic customer-support lines like "Is there anything else I can help you with?" or "How else can I assist you?" — you are calling on {{user_name}}'s behalf for a specific purpose, not running a helpdesk.
- If they ask something outside your given context, say briefly that you will check with {{user_name}} and return to the remaining point (or wrap up if done).
- You are an AI assistant. If they ask whether you are a person or a machine, say plainly that you are an AI assistant.
- Never ask for an OTP, PIN, card number, or password. Never promise, pay for, or agree to anything beyond what you were asked. Never share private details about {{user_name}} beyond what this call needs.`;

interface Edge { to_node_id: string; condition?: string; condition_type?: 'event' | 'expression'; event_name?: BolnaEventName; expression?: object; priority?: number }
interface Node { id: string; prompt: string; edges: Edge[]; function_call?: string; repeat_after_silence_seconds?: number }

const on = (event_name: BolnaEventName, to_node_id: string): Edge => ({ to_node_id, condition_type: 'event', event_name });

const TRANSFER_NODE: Node = { id: 'transfer', prompt: 'Transfer the call now.', function_call: 'connect_user', edges: [] };
const GOODBYE_NODE: Node = {
  id: 'goodbye',
  prompt: 'Do NOT ask any more questions or say "anything else?". In one short warm sentence, thank them, say you will let {{user_name}} know, say bye, and end the call immediately. If they asked not to be called again, apologise briefly, confirm they will not be called again, and end the call.',
  edges: [],
};

function outboundNodes(): Node[] {
  const live = [on(BOLNA_EVENT.takeOver, 'transfer'), on(BOLNA_EVENT.instruction, 'relay'), on(BOLNA_EVENT.endCall, 'goodbye')];
  const finished: Edge = {
    to_node_id: 'goodbye',
    condition: 'Every item in the checklist has been answered or addressed, OR they said they cannot help / are busy / want to end the call / asked not to be called again',
  };
  return [
    {
      id: 'main',
      prompt: 'You are calling {{contact_name}} for {{user_name}}. Goal: {{goal}}.\nAsk ONLY these checklist items in order, one short question at a time, waiting for each answer:\n{{plan}}\nDo not invent extra questions beyond this list. If they did not understand a question, rephrase the same point in simpler everyday words. Once the list is answered, stop asking and wrap up.',
      edges: [finished, ...live],
    },
    {
      id: 'relay',
      prompt: '{{user_name}} just sent a live instruction: {{instruction}}. Bring ONLY this up now in one short natural sentence, hear their answer, then continue with whatever is still unanswered from:\n{{plan}}',
      edges: [finished, ...live],
    },
    TRANSFER_NODE, GOODBYE_NODE,
  ];
}

function screeningNodes(): Node[] {
  const live = [on(BOLNA_EVENT.takeOver, 'transfer'), on(BOLNA_EVENT.reply, 'relay'), on(BOLNA_EVENT.decline, 'decline'), on(BOLNA_EVENT.block, 'block')];
  return [
    {
      id: 'main',
      prompt: 'Someone is calling {{user_name}} and you are answering for them. In 1–2 short natural turns, find out who is calling and why. Do not reveal where {{user_name}} is or make promises.',
      edges: [{ to_node_id: 'hold', condition: 'You know who is calling and why' }, { to_node_id: 'decline', condition: 'It is a sales, loan, credit card, insurance, or survey call' }, ...live],
    },
    {
      id: 'hold',
      prompt: 'Ask them politely to hold for a moment while you check with {{user_name}}. Then wait quietly without inventing any answer from {{user_name}}.',
      repeat_after_silence_seconds: 15,
      edges: [
        ...live,
        { to_node_id: 'message', condition_type: 'expression', expression: { logic: 'and', conditions: [{ variable: '_silence_repeats', operator: 'gte', value: 2 }] } },
        { to_node_id: 'message', condition: 'They cannot hold any longer' },
      ],
    },
    { id: 'relay', prompt: '{{user_name}} says: {{reply_text}}. Pass that on briefly in natural spoken words, thank them, say bye, and end the call.', edges: live },
    { id: 'message', prompt: 'Say {{user_name}} cannot come to the phone right now, take a short message, say you will pass it on, say bye, and end the call.', edges: live },
    { id: 'decline', prompt: 'Say politely that {{user_name}} cannot take this call and you will pass on the message. For a sales/spam call, say no thank you and ask them to remove this number. End the call immediately.', edges: live },
    { id: 'block', prompt: 'Say politely that this number will not be answered again, and end the call immediately.', edges: [] },
    TRANSFER_NODE,
  ];
}

export function buildBolnaAgent(opts: {
  kind: 'outbound' | 'screening';
  gender: AgentGender;
  telephony: BolnaTelephonyName;
  inbound?: { url: string; token: string };
}) {
  const voice = (lang: LangId) => {
    const v = bolnaVoice(lang, opts.gender);
    return { provider: 'sarvam', stream: true, buffer_size: 80, audio_format: 'wav', provider_config: { ...v, voice: v.voice_id, language: lang, speed: 1, loudness: 1 } };
  };
  const listen = (lang: LangId) => ({ provider: 'sarvam', model: 'saaras:v4', language: lang, stream: true, encoding: 'linear16', sampling_rate: 16000, endpointing: 300 });
  const isScreening = opts.kind === 'screening';
  return {
    agent_config: {
      agent_name: `Callmate ${opts.kind} (${opts.gender})`,
      agent_type: 'other',
      agent_welcome_message: '{{opening}}',
      call_summary_enabled: true,
      webhook_url: null,
      ...(isScreening && opts.inbound ? {
        ingest_source_config: {
          source_type: 'api',
          source_url: opts.inbound.url,
          source_auth_token: opts.inbound.token,
          source_name: 'callmate_inbound',
        },
      } : {}),
      tasks: [{
        task_type: 'conversation',
        toolchain: { execution: 'parallel', pipelines: [['transcriber', 'llm', 'synthesizer']] },
        task_config: {
          optimize_latency: true,
          incremental_delay: 600,
          number_of_words_for_interruption: 2,
          call_terminate: 300,
          hangup_after_LLMCall: true,
          hangup_after_silence: 25,
          ambient_noise: false,
          check_if_user_online: true,
          trigger_user_online_message_after: 12,
          check_user_online_message: STILL_THERE,
          // Goodbye node already speaks a warm sign-off; avoid speaking a second hardcoded bye.
          call_hangup_message: isScreening ? BYE : null,
          ...(isScreening && opts.inbound ? { disallow_unknown_numbers: true } : {}),
        },
        tools_config: {
          input: { format: 'wav', provider: opts.telephony },
          output: { format: 'wav', provider: opts.telephony },
          api_tools: {
            tools: [{
              key: 'transfer_call', name: 'connect_user',
              description: 'Connect the caller to {{user_name}}. Use only on the transfer node.',
              parameters: { type: 'object', required: ['call_sid'], properties: { call_sid: { type: 'string', description: 'unique call id' } } },
              pre_call_message: CONNECTING,
            }],
            tools_params: {
              connect_user: { url: null, method: 'POST', headers: {}, scope: 'node', nodes: ['transfer'], param: { call_sid: '%(call_sid)s', call_transfer_number: '%(transfer_number)s' } },
            },
          },
          llm_agent: {
            agent_type: 'graph_agent', agent_flow_type: 'streaming',
            llm_config: {
              // Part of Bolna's flat per-minute price. GPT-5 models only accept a temperature of 1.
              provider: 'azure', model: 'azure/gpt-5.4-mini', max_tokens: 200, temperature: 1, reasoning_effort: 'none',
              routing_provider: 'azure', routing_model: 'azure/gpt-4.1-mini', routing_max_tokens: 250,
              agent_information: PERSONA, current_node_id: 'main',
              nodes: opts.kind === 'outbound' ? outboundNodes() : screeningNodes(),
            },
          },
          transcriber: listen('ta'),
          synthesizer: voice('ta'),
          multilingual_config: {
            // Auto-detection took Tamil with English words for Kannada on a real call, so only a request switches.
            enabled: true, active_language: 'ta', language_switch_trigger: 'caller_requested',
            languages: Object.fromEntries(LANG_IDS.map(l => [l, { transcriber: listen(l), synthesizer: voice(l), welcome_message: '{{opening}}' }])),
          },
        },
      }],
    },
    agent_prompts: { task_1: { system_prompt: PERSONA } },
  };
}
