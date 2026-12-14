// Optional smarter parsing with Google Gemini's free tier. Only runs if GEMINI_API_KEY is set in Vercel.
// The app falls back to its built-in parser whenever this returns an error, so it can never block saving.
const CATEGORIES = ['Grocery', 'Utilities', 'Medicine', 'School', 'Fuel', 'Transport', 'Household', 'Food Out', 'Clothes', 'Other'];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export async function POST(request: Request): Promise<Response> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: 'ai_off' }, 501);

  // Only signed-in family members may use the key.
  const sbUrl = process.env.VITE_SUPABASE_URL;
  const sbKey = process.env.VITE_SUPABASE_ANON_KEY;
  const auth = request.headers.get('authorization') ?? '';
  if (!sbUrl || !sbKey || !auth.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401);
  const who = await fetch(`${sbUrl}/auth/v1/user`, { headers: { apikey: sbKey, authorization: auth } });
  if (!who.ok) return json({ error: 'unauthorized' }, 401);

  let body: { text?: string; people?: string[] };
  try {
    body = (await request.json()) as { text?: string; people?: string[] };
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const text = String(body.text ?? '').slice(0, 1000);
  const people = (body.people ?? []).map(String).slice(0, 20);
  if (!text.trim()) return json({ error: 'empty' }, 400);

  const prompt = `You turn one spoken note from a Pakistani family (English, Urdu, or Roman Urdu, possibly with speech-recognition mistakes) into JSON for a household budget app.
Family members: ${people.join(', ') || 'unknown'}.
Categories: ${CATEGORIES.join(', ')}.
Rules:
- intent "bought" if money was spent/paid, "need" if it is a request for things to buy.
- items: clean short English or Roman Urdu names as people say them (e.g. "Doodh", "Atta", "Double Roti"), qty like "2 kg" or "12" if said.
- price per item ONLY if a price was said for that item. If one amount covers several items, put it in total and leave item prices null. Never invent or split prices.
- total in rupees as a number, or null if no amount was said or intent is "need". Convert "hazar"=1000, "sau"=100, "lakh"=100000.
- person: the family member's name who paid (bought) or asked (need), exactly as in the list, or null if none mentioned. Relation words count: ammi/ami/amma = the mother, abbu/baba/papa = the father, bhabi/bhabhi, baji/aapi, bhai. If the name said fits more than one member (e.g. just "Faiza" when there are two), return null. Never guess.
- urgent true if they say urgent/jaldi/abhi/foran.
Return only JSON: {"intent":"bought"|"need","items":[{"name":string,"qty":string|null,"price":number|null}],"total":number|null,"category":string,"person":string|null,"urgent":boolean}
Note: ${JSON.stringify(text)}`;

  const model = process.env.GEMINI_MODEL || 'gemini-flash-latest';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0 },
    }),
  });
  if (!r.ok) return json({ error: 'ai_failed', status: r.status }, 502);
  const data = (await r.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const out = data.candidates?.[0]?.content?.parts?.[0]?.text;
  try {
    return json(JSON.parse(out ?? ''));
  } catch {
    return json({ error: 'ai_bad_json' }, 502);
  }
}
