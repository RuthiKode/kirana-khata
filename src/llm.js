// Optional AI fallback. Only used when the rules can't understand a sentence
// AND an ANTHROPIC_API_KEY is set. The app works fully without it.

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';

function enabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

async function extract(text, customerNames) {
  if (!enabled()) return null;
  const prompt = [
    'You read one sentence a kirana shopkeeper in India said about their credit (udhaar) ledger.',
    'It may be Hindi, Telugu, Marathi, Tamil, Bengali, English or a mix, in any script.',
    `Known customers: ${customerNames.join(', ')}.`,
    'Reply with only JSON: {"intent": one of credit|payment|balance|dues|remind|summary|undo|unknown,',
    '"name": customer name in Latin letters or null, "amount": number in rupees or null}.',
    'credit = customer took goods on credit. payment = customer paid money back.',
    `Sentence: ${text}`,
  ].join('\n');

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({ model: MODEL, max_tokens: 200, messages: [{ role: 'user', content: prompt }] }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const raw = (data.content || []).map((b) => b.text || '').join('');
    const json = raw.match(/\{[\s\S]*\}/);
    return json ? JSON.parse(json[0]) : null;
  } catch {
    return null;
  }
}

module.exports = { enabled, extract, MODEL };
