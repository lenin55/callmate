export interface LlmConfig {
  sarvamApiKey?: string;
  geminiApiKey?: string;
}

/** Extract JSON object or array from an LLM response that may contain markdown fences. */
function extractJson<T>(raw: string): T | null {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const objMatch = cleaned.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    if (!objMatch) return null;
    try {
      return JSON.parse(objMatch[1]) as T;
    } catch {
      return null;
    }
  }
}

async function askSarvam(apiKey: string, systemPrompt: string, userPrompt: string): Promise<string | null> {
  try {
    const res = await fetch('https://api.sarvam.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-subscription-key': apiKey,
      },
      body: JSON.stringify({
        model: 'sarvam-105b-conversations',
        temperature: 0.3,
        max_tokens: 1400,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(7500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content ?? null;
  } catch {
    return null;
  }
}

async function askGemini(apiKey: string, systemPrompt: string, userPrompt: string): Promise<string | null> {
  for (const model of ['gemini-3.5-flash-lite', 'gemini-3.8-flash']) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 1400, responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(6500),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) return text;
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * Queries Sarvam (`sarvam-105b-conversations`, tuned for Indian languages) and Google Gemini
 * (`gemini-3.5-flash-lite` / `gemini-3.8-flash`) with automatic failover, returning parsed JSON.
 */
export async function generateJsonWithLlm<T>(cfg: LlmConfig, systemPrompt: string, userPrompt: string): Promise<T | null> {
  if (cfg.sarvamApiKey) {
    const raw = await askSarvam(cfg.sarvamApiKey, systemPrompt, userPrompt);
    const parsed = raw ? extractJson<T>(raw) : null;
    if (parsed) return parsed;
  }
  if (cfg.geminiApiKey) {
    const raw = await askGemini(cfg.geminiApiKey, systemPrompt, userPrompt);
    const parsed = raw ? extractJson<T>(raw) : null;
    if (parsed) return parsed;
  }
  return null;
}
