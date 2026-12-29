-- Move saved openings from the old formal defaults to the casual ones. Both parts still say it is an AI
-- assistant and that the call may be recorded. Each part is only replaced where it still equals the old
-- default, so anything an admin has edited is left alone.

UPDATE "Template" SET
  "disclosure" = CASE WHEN "disclosure" = 'வணக்கம், நான் {user} AI உதவியாளர், Callmate-இலிருந்து பேசுகிறேன்.' THEN 'வணக்கம்ங்க, நான் {user} AI அசிஸ்டன்ட், Callmate-ல இருந்து பேசுறேன்.' ELSE "disclosure" END,
  "recordingNotice" = CASE WHEN "recordingNotice" = 'இந்த அழைப்பு பதிவு செய்யப்படலாம்.' THEN 'இந்த கால் ரெக்கார்ட் ஆகலாம்ங்க.' ELSE "recordingNotice" END,
  "version" = "version" + 1, "updatedAt" = CURRENT_TIMESTAMP
WHERE "language" = 'ta' AND ("disclosure" = 'வணக்கம், நான் {user} AI உதவியாளர், Callmate-இலிருந்து பேசுகிறேன்.' OR "recordingNotice" = 'இந்த அழைப்பு பதிவு செய்யப்படலாம்.');

UPDATE "Template" SET
  "disclosure" = CASE WHEN "disclosure" = 'नमस्ते, यह Callmate से {user} AI असिस्टेंट है।' THEN 'नमस्ते जी, मैं {user} AI असिस्टेंट हूँ, Callmate से।' ELSE "disclosure" END,
  "recordingNotice" = CASE WHEN "recordingNotice" = 'यह कॉल रिकॉर्ड की जा सकती है।' THEN 'वैसे, ये कॉल रिकॉर्ड हो सकती है।' ELSE "recordingNotice" END,
  "version" = "version" + 1, "updatedAt" = CURRENT_TIMESTAMP
WHERE "language" = 'hi' AND ("disclosure" = 'नमस्ते, यह Callmate से {user} AI असिस्टेंट है।' OR "recordingNotice" = 'यह कॉल रिकॉर्ड की जा सकती है।');

UPDATE "Template" SET
  "disclosure" = CASE WHEN "disclosure" = 'నమస్కారం, ఇది Callmate నుండి {user} AI అసిస్టెంట్.' THEN 'హలో అండి, నేను {user} AI అసిస్టెంట్‌ని, Callmate నుంచి మాట్లాడుతున్నా.' ELSE "disclosure" END,
  "recordingNotice" = CASE WHEN "recordingNotice" = 'ఈ కాల్ రికార్డ్ కావచ్చు.' THEN 'ఈ కాల్ రికార్డ్ అవ్వొచ్చండి.' ELSE "recordingNotice" END,
  "version" = "version" + 1, "updatedAt" = CURRENT_TIMESTAMP
WHERE "language" = 'te' AND ("disclosure" = 'నమస్కారం, ఇది Callmate నుండి {user} AI అసిస్టెంట్.' OR "recordingNotice" = 'ఈ కాల్ రికార్డ్ కావచ్చు.');

UPDATE "Template" SET
  "disclosure" = CASE WHEN "disclosure" = 'നമസ്കാരം, ഇത് Callmate-ൽ നിന്ന് {user} AI അസിസ്റ്റന്റ് ആണ്.' THEN 'ഹലോ, ഞാൻ {user} AI അസിസ്റ്റന്റാണ്, Callmate-ൽ നിന്നാ സംസാരിക്കുന്നേ.' ELSE "disclosure" END,
  "recordingNotice" = CASE WHEN "recordingNotice" = 'ഈ കോൾ റെക്കോർഡ് ചെയ്തേക്കാം.' THEN 'ഈ കോൾ റെക്കോർഡ് ചെയ്തേക്കാം കേട്ടോ.' ELSE "recordingNotice" END,
  "version" = "version" + 1, "updatedAt" = CURRENT_TIMESTAMP
WHERE "language" = 'ml' AND ("disclosure" = 'നമസ്കാരം, ഇത് Callmate-ൽ നിന്ന് {user} AI അസിസ്റ്റന്റ് ആണ്.' OR "recordingNotice" = 'ഈ കോൾ റെക്കോർഡ് ചെയ്തേക്കാം.');

UPDATE "Template" SET
  "disclosure" = CASE WHEN "disclosure" = 'ನಮಸ್ಕಾರ, ಇದು Callmate ನಿಂದ {user} AI ಸಹಾಯಕ.' THEN 'ಹಲೋ, ನಾನು {user} AI ಅಸಿಸ್ಟೆಂಟ್, Callmate ಇಂದ ಮಾತಾಡ್ತಿದ್ದೀನಿ.' ELSE "disclosure" END,
  "recordingNotice" = CASE WHEN "recordingNotice" = 'ಈ ಕರೆ ರೆಕಾರ್ಡ್ ಆಗಬಹುದು.' THEN 'ಈ ಕಾಲ್ ರೆಕಾರ್ಡ್ ಆಗ್ಬಹುದು.' ELSE "recordingNotice" END,
  "version" = "version" + 1, "updatedAt" = CURRENT_TIMESTAMP
WHERE "language" = 'kn' AND ("disclosure" = 'ನಮಸ್ಕಾರ, ಇದು Callmate ನಿಂದ {user} AI ಸಹಾಯಕ.' OR "recordingNotice" = 'ಈ ಕರೆ ರೆಕಾರ್ಡ್ ಆಗಬಹುದು.');

UPDATE "Template" SET
  "disclosure" = CASE WHEN "disclosure" = 'নমস্কার, এটি Callmate থেকে {user} AI সহকারী।' THEN 'হ্যালো, আমি {user} AI অ্যাসিস্ট্যান্ট, Callmate থেকে বলছি।' ELSE "disclosure" END,
  "recordingNotice" = CASE WHEN "recordingNotice" = 'এই কলটি রেকর্ড করা হতে পারে।' THEN 'এই কলটা রেকর্ড হতে পারে কিন্তু।' ELSE "recordingNotice" END,
  "version" = "version" + 1, "updatedAt" = CURRENT_TIMESTAMP
WHERE "language" = 'bn' AND ("disclosure" = 'নমস্কার, এটি Callmate থেকে {user} AI সহকারী।' OR "recordingNotice" = 'এই কলটি রেকর্ড করা হতে পারে।');

UPDATE "Template" SET
  "disclosure" = CASE WHEN "disclosure" = 'नमस्कार, हा Callmate कडून {user} AI सहाय्यक आहे.' THEN 'हॅलो, मी {user} AI असिस्टंट आहे, Callmate मधून.' ELSE "disclosure" END,
  "recordingNotice" = CASE WHEN "recordingNotice" = 'हा कॉल रेकॉर्ड केला जाऊ शकतो.' THEN 'हा कॉल रेकॉर्ड होऊ शकतो हं.' ELSE "recordingNotice" END,
  "version" = "version" + 1, "updatedAt" = CURRENT_TIMESTAMP
WHERE "language" = 'mr' AND ("disclosure" = 'नमस्कार, हा Callmate कडून {user} AI सहाय्यक आहे.' OR "recordingNotice" = 'हा कॉल रेकॉर्ड केला जाऊ शकतो.');
