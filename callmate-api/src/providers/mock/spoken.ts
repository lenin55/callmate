/**
 * Fixed lines the assistant falls back to when the live model has nothing to say. They are spoken
 * aloud, so they use everyday spoken forms (பேச்சுத் தமிழ், Hinglish, …), never textbook ones, and
 * avoid verb forms that give the assistant, the user or the other person a gender.
 * `item` and `text` are the plan item / instruction, which stay in the language the user typed.
 */
import type { LangId } from '@callmate/shared';

export interface SpokenCopy {
  next: (item: string) => string;
  check: (you: string, item: string) => string;
  oneMore: (you: string, text: string) => string;
  done: (you: string) => string;
  wrapUp: (you: string) => string;
  optOut: string;
  takeover: (you: string) => string;
  /** The simulated other person. */
  goAhead: string;
  answers: [string, string, string];
  noted: string;
}

export const SPOKEN: Record<LangId, SpokenCopy> = {
  en: {
    next: item => `Got it. Also, could you confirm: ${item}?`,
    check: (you, item) => `${you} asked me to check: ${item}?`,
    oneMore: (you, text) => `One more thing ${you} asked me: ${text}?`,
    done: you => `Thank you! I'll let ${you} know.`,
    wrapUp: you => `Thank you so much for your time. I'll let ${you} know. Goodbye!`,
    optOut: "I understand. We won't call again. Goodbye.",
    takeover: you => `One moment, connecting you to ${you}.`,
    goAhead: 'Yes, go ahead.',
    answers: ['Sure, that works.', 'Yes, we can do that.', 'Okay, noted.'],
    noted: 'Okay, noted.',
  },
  ta: {
    next: item => `ஆ, ஓகேங்க. அப்புறம், ${item}, இதை கொஞ்சம் சொல்லுங்களேன்?`,
    check: (you, item) => `${you} ஒண்ணு கேட்க சொன்னாங்க, ${item}?`,
    oneMore: (you, text) => `ஆ, ${you} இன்னொண்ணு கேட்க சொன்னாங்க, ${text}?`,
    done: you => `சரிங்க, ரொம்ப தேங்க்ஸ்! நான் ${you}-கிட்ட சொல்லிடுறேன்.`,
    wrapUp: you => `ரொம்ப தேங்க்ஸ்ங்க. நான் ${you}-கிட்ட சொல்லிடுறேன். பை!`,
    optOut: 'ஓ சரிங்க, புரியுது. இனிமே கால் பண்ண மாட்டோம். சாரிங்க, பை.',
    takeover: you => `ஒரு நிமிஷம்ங்க, ${you}-கிட்ட கனெக்ட் பண்றேன்.`,
    goAhead: 'ம்ம், சொல்லுங்க.',
    answers: ['ஆ, ஓகேங்க.', 'ஆமாங்க, பண்ணிடலாம்.', 'சரிங்க, நோட் பண்ணிட்டேன்.'],
    noted: 'சரிங்க, நோட் பண்ணிட்டேன்.',
  },
  hi: {
    next: item => `अच्छा, ठीक है। और हाँ, ज़रा ये बता दीजिए, ${item}?`,
    check: (you, item) => `${you} ने एक चीज़ पूछने को बोला है, ${item}?`,
    oneMore: (you, text) => `अच्छा, ${you} ने एक और चीज़ पूछने को बोला है, ${text}?`,
    done: you => `ठीक है जी, थैंक यू! ये बात ${you} तक पहुँच जाएगी।`,
    wrapUp: you => `बहुत-बहुत थैंक यू जी। ये बात ${you} तक पहुँच जाएगी। बाय!`,
    optOut: 'अच्छा जी, समझ गए। अब कॉल नहीं आएगी। सॉरी, बाय।',
    takeover: you => `बस एक सेकंड, ${you} से बात कराते हैं।`,
    goAhead: 'हाँ जी, बोलिए।',
    answers: ['हाँ, ठीक है।', 'हाँ जी, हो जाएगा।', 'ओके, नोट कर लिया।'],
    noted: 'ओके, नोट कर लिया।',
  },
  te: {
    next: item => `ఆ, ఓకే అండి. ఇంకోటి, ${item}, ఇది కొంచెం చెప్తారా?`,
    check: (you, item) => `${you} ఒకటి అడగమన్నారు, ${item}?`,
    oneMore: (you, text) => `ఆ, ${you} ఇంకోటి అడగమన్నారు, ${text}?`,
    done: you => `సరే అండి, థాంక్యూ! నేను ${you} గారికి చెప్పేస్తా.`,
    wrapUp: you => `చాలా థాంక్స్ అండి. నేను ${you} గారికి చెప్పేస్తా. బై!`,
    optOut: 'ఓ సరే అండి, అర్థమైంది. ఇంక కాల్ చెయ్యం. సారీ అండి, బై.',
    takeover: you => `ఒక్క నిమిషం అండి, ${you} గారికి కనెక్ట్ చేస్తున్నా.`,
    goAhead: 'ఆ, చెప్పండి.',
    answers: ['ఆ, ఓకే అండి.', 'హా, చేసేద్దాం.', 'సరే, నోట్ చేసుకున్నా.'],
    noted: 'సరే, నోట్ చేసుకున్నా.',
  },
  ml: {
    next: item => `ആ, ഓക്കേ. പിന്നെ, ${item}, ഇതൊന്ന് പറയാമോ?`,
    check: (you, item) => `${you} ഒരു കാര്യം ചോദിക്കാൻ പറഞ്ഞു, ${item}?`,
    oneMore: (you, text) => `ആ, ${you} ഒരു കാര്യം കൂടി ചോദിക്കാൻ പറഞ്ഞു, ${text}?`,
    done: you => `ശരി, താങ്ക്യൂ! ഞാൻ ${you}-നോട് പറഞ്ഞേക്കാം.`,
    wrapUp: you => `ഒരുപാട് താങ്ക്സ് കേട്ടോ. ഞാൻ ${you}-നോട് പറഞ്ഞേക്കാം. ബൈ!`,
    optOut: 'ഓ ശരി, മനസ്സിലായി. ഇനി വിളിക്കില്ല കേട്ടോ. സോറി, ബൈ.',
    takeover: you => `ഒരു മിനിറ്റേ, ${you}-ന് കണക്ട് ചെയ്യാം.`,
    goAhead: 'ആ, പറഞ്ഞോളൂ.',
    answers: ['ആ, ഓക്കേ.', 'ആ, ചെയ്യാല്ലോ.', 'ശരി, നോട്ട് ചെയ്തു.'],
    noted: 'ശരി, നോട്ട് ചെയ്തു.',
  },
  kn: {
    next: item => `ಹಾಂ, ಓಕೆ. ಆಮೇಲೆ, ${item}, ಇದೊಂದ್ ಸ್ವಲ್ಪ ಹೇಳ್ತೀರಾ?`,
    check: (you, item) => `${you} ಒಂದ್ ವಿಷ್ಯ ಕೇಳೋಕ್ ಹೇಳಿದ್ರು, ${item}?`,
    oneMore: (you, text) => `ಹಾಂ, ${you} ಇನ್ನೊಂದ್ ವಿಷ್ಯ ಕೇಳೋಕ್ ಹೇಳಿದ್ರು, ${text}?`,
    done: you => `ಸರಿ, ಥ್ಯಾಂಕ್ಸ್! ನಾನು ${you} ಅವ್ರಿಗೆ ಹೇಳ್ತೀನಿ.`,
    wrapUp: you => `ತುಂಬಾ ಥ್ಯಾಂಕ್ಸ್. ನಾನು ${you} ಅವ್ರಿಗೆ ಹೇಳ್ತೀನಿ. ಬೈ!`,
    optOut: 'ಓ ಸರಿ, ಗೊತ್ತಾಯ್ತು. ಇನ್ಮೇಲೆ ಕಾಲ್ ಮಾಡಲ್ಲ. ಸಾರಿ, ಬೈ.',
    takeover: you => `ಒಂದ್ ನಿಮಿಷ, ${you} ಅವ್ರಿಗೆ ಕನೆಕ್ಟ್ ಮಾಡ್ತೀನಿ.`,
    goAhead: 'ಹಾಂ, ಹೇಳಿ.',
    answers: ['ಹಾಂ, ಓಕೆ.', 'ಹೌದು, ಮಾಡಬಹುದು.', 'ಸರಿ, ನೋಟ್ ಮಾಡ್ಕೊಂಡೆ.'],
    noted: 'ಸರಿ, ನೋಟ್ ಮಾಡ್ಕೊಂಡೆ.',
  },
  bn: {
    next: item => `আচ্ছা, ঠিক আছে। আর হ্যাঁ, একটু বলবেন, ${item}?`,
    check: (you, item) => `${you} একটা কথা জানতে বলেছেন, ${item}?`,
    oneMore: (you, text) => `আচ্ছা, ${you} আরেকটা কথা জানতে বলেছেন, ${text}?`,
    done: you => `ঠিক আছে, থ্যাংক ইউ! আমি ${you}-কে বলে দেব।`,
    wrapUp: you => `অনেক থ্যাংক ইউ। আমি ${you}-কে বলে দেব। বাই!`,
    optOut: 'ও আচ্ছা, বুঝেছি। আর ফোন করব না। সরি, বাই।',
    takeover: you => `এক মিনিট, ${you}-এর সঙ্গে কানেক্ট করে দিচ্ছি।`,
    goAhead: 'হ্যাঁ, বলুন।',
    answers: ['হ্যাঁ, ঠিক আছে।', 'হ্যাঁ, হয়ে যাবে।', 'আচ্ছা, নোট করে নিলাম।'],
    noted: 'আচ্ছা, নোট করে নিলাম।',
  },
  mr: {
    next: item => `हं, ओके. आणि हो, जरा हे सांगाल का, ${item}?`,
    check: (you, item) => `${you} यांनी एक गोष्ट विचारायला सांगितलीय, ${item}?`,
    oneMore: (you, text) => `हं, ${you} यांनी अजून एक विचारायला सांगितलंय, ${text}?`,
    done: you => `ठीक आहे, थँक यू! ${you} यांना हे कळेल.`,
    wrapUp: you => `खूप थँक्स हं. ${you} यांना हे कळेल. बाय!`,
    optOut: 'अच्छा, कळलं. आता परत कॉल नाही करणार. सॉरी, बाय.',
    takeover: you => `एक मिनिट हं, ${you} यांच्याशी कनेक्ट होतंय.`,
    goAhead: 'हां, बोला ना.',
    answers: ['हो, चालेल.', 'हो, होऊन जाईल.', 'ओके, नोट केलं.'],
    noted: 'ओके, नोट केलं.',
  },
};

export const spokenFor = (lang: LangId): SpokenCopy => SPOKEN[lang] ?? SPOKEN.en;
