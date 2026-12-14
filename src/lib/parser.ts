// Turns a spoken sentence like "bought 2 kg doodh and bread for 650" into structured fields.
// Free, offline, no AI key needed. Handles English + Roman Urdu as Chrome's speech engine writes it.
import { CATEGORY_WORDS, type Category } from './categories';

export type ParsedItem = { name: string; qty?: string; price?: number };
export type Parsed = {
  intent: 'bought' | 'need';
  items: ParsedItem[];
  total: number | null;
  category: Category;
  personId: string | null; // payer for "bought", requester for "need"; null = the speaker
  askPerson?: string[]; // name was ambiguous ("Faiza" with two Faizas): ask which of these
  urgent: boolean;
  warnings: string[];
};
export type Person = { id: string; name: string };

const URDU_DIGITS: Record<string, string> = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};
const WORD_NUMS: Record<string, string> = {
  one: '1', ek: '1', two: '2', do: '2', three: '3', teen: '3', four: '4', char: '4', chaar: '4', five: '5', panch: '5', paanch: '5',
  six: '6', chay: '6', seven: '7', saat: '7', eight: '8', aath: '8', nine: '9', nau: '9', ten: '10', das: '10', dozen: '12',
  half: '0.5', aadha: '0.5', adha: '0.5', aadhi: '0.5', adhi: '0.5', dedh: '1.5', dhai: '2.5', dhaai: '2.5',
};
// Number-words that are also common Urdu words ("do" = give, "das"...) only count when followed by a unit.
const RISKY_WORD_NUMS = new Set(['do', 'das', 'char', 'chay', 'nau', 'ek']);

const UNIT =
  '(?:kg|kgs|kilo|kilos|kilogram|kilograms|g|gm|gms|gram|grams|ltr|litre|litres|liter|liters|l|ml|dozen|darjan|packet|packets|pack|packs|pkt|pcs|pc|piece|pieces|bottle|bottles|dabba|dabbay|box|boxes|bag|bags|tin|tins|loaf|loaves|bundle|gaddi|pao|paao|tray|cylinder|cylinders|units?|tablets?|strips?)';
const MONEY_AFTER = '(?:rs|rupees|rupee|rupay|rupaye|rupaiye|rupe|pkr|/-)';
const MONEY_BEFORE = '(?:rs|pkr|for|=|of|at|mein|main|me|ka|ki|ke|price|cost|worth)';

const BOUGHT_WORDS = [
  'bought', 'buy', 'purchased', 'purchase', 'paid', 'pay', 'spent', 'spend', 'got', 'liye', 'liya', 'li', 'lia', 'lie', 'khareeda',
  'khareedi', 'khareede', 'kharida', 'kharidi', 'kharide', 'kharid', 'khareed', 'laya', 'layi', 'laye', 'lai', 'aaye', 'aya', 'diye',
  'diya', 'di', 'bhara', 'bhari', 'recharge', 'dalwaya', 'dalwai', 'dalwaye', 'bharwaya', 'karwaya', 'karwai', 'mangwaya', 'mangwai',
];
const NEED_WORDS = [
  'need', 'needs', 'needed', 'want', 'wants', 'chahiye', 'chahye', 'chahiyay', 'chahie', 'chaiye', 'lana', 'lani', 'lane', 'laana',
  'laani', 'bring', 'get', 'required', 'require', 'khatam', 'finished', 'order', 'mangwana', 'mangwa', 'add', 'list',
];
const URGENT_WORDS = ['urgent', 'urgently', 'jaldi', 'abhi', 'asap', 'foran', 'fauran', 'zaroori', 'zaruri', 'today', 'aaj'];
const TOTAL_WORDS = ['total', 'kul', 'altogether', 'overall', 'sab', 'sub', 'all'];
const FILLER = new Set([
  'i', 'we', 'me', 'my', 'our', 'us', 'maine', 'mainay', 'mene', 'humne', 'hum', 'mai', 'main', 'mein', 'ne', 'nay', 'hai', 'hain', 'he',
  'ho', 'tha', 'thi', 'the', 'a', 'an', 'some', 'from', 'shop', 'store', 'market', 'bazaar', 'bazar', 'dukaan', 'dukan', 'mart', 'today',
  'aaj', 'kal', 'yesterday', 'ki', 'ka', 'ke', 'ko', 'se', 'say', 'for', 'of', 'with', 'and', 'aur', 'or', 'also', 'bhi', 'please', 'plz',
  'hamein', 'humein', 'mujhe', 'ghar', 'home', 'house', 'is', 'are', 'was', 'were', 'it', 'this', 'that', 'by', 'to', 'in', 'on', 'at',
  'just', 'then', 'phir', 'gaya', 'gayi', 'gaye', 'kar', 'karo', 'karna', 'wala', 'wali', 'walay', 'wale', 'ya', 'okay', 'ok', 'so',
  'rupees', 'rupee', 'rupay', 'rupaye', 'rs', 'pkr', 'price', 'cost', 'worth', 'total', 'kul', 'altogether', 'overall', 'sab', 'all',
  'paid', 'by', 'bhai', 'sahab', 'jaan', 'ji', 'item', 'items', 'cheez', 'cheezein', 'saman', 'samaan', 'lekar', 'le', 'aao', 'aana', 'ana',
  'is', 'mahine', 'month', 'week',
  ...BOUGHT_WORDS, ...NEED_WORDS, ...URGENT_WORDS,
]);

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (text: string, w: string) => new RegExp(`(^|[^a-z])${esc(w)}([^a-z]|$)`).test(text);
const titleCase = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

export function normalize(raw: string): string {
  let t = raw.toLowerCase();
  t = t.replace(/[۰-۹٠-٩]/g, (d) => URDU_DIGITS[d] ?? d);
  t = t.replace(/(\d),(\d{3})\b/g, '$1$2').replace(/(\d),(\d{3})\b/g, '$1$2'); // 1,20,000 / 1,200
  t = t.replace(/rs\.?\s*/g, 'rs ').replace(/₨/g, 'rs ');
  t = t.replace(/(\d)\s*\/-/g, '$1 rs');
  t = t.replace(/(\d)(rs|kg|g|l|ml|k)\b/g, '$1 $2');
  // word numbers: only safe ones always; risky ones only before a unit
  t = t.replace(/\b([a-z]+)\b(\s+(\S+))?/g, (m, w: string, rest: string | undefined, next: string | undefined) => {
    const n = WORD_NUMS[w];
    if (!n) return m;
    const nextIsUnit = next !== undefined && new RegExp(`^${UNIT}$`).test(next);
    if (RISKY_WORD_NUMS.has(w) && !nextIsUnit) return m;
    if (w === 'dozen' && !nextIsUnit) return `12${rest ?? ''}`;
    return `${n}${rest ?? ''}`;
  });
  // 2 hazar 500 / 2 thousand / 1.5k / 5 sau / 1 lakh
  t = t.replace(/(\d+(?:\.\d+)?)\s*(?:lakh|lac|lakhs)\b/g, (_, n) => String(Math.round(parseFloat(n) * 100000)));
  t = t.replace(/(\d+(?:\.\d+)?)\s*(?:hazar|hazaar|hazaar|hajar|thousand|k)\b(?:\s+(\d{1,3})\b(?!\s*(?:kg|g|l|ml)))?/g,
    (_, n, extra) => String(Math.round(parseFloat(n) * 1000 + (extra ? parseInt(extra, 10) : 0))));
  t = t.replace(/(\d+)\s*(?:sau|so|hundred)\b(?:\s+(\d{1,2})\b)?/g, (_, n, extra) => String(parseInt(n, 10) * 100 + (extra ? parseInt(extra, 10) : 0)));
  return t.replace(/\s+/g, ' ').trim();
}

type Seg = { text: string; price?: number; qty?: string };

function extractFromSegment(seg: string): Seg {
  let s = ` ${seg} `;
  let price: number | undefined;
  let qty: string | undefined;

  // explicit money: "for 650", "rs 650", "650 rupees", "650 ka", "= 650"
  const moneyRes = [
    new RegExp(`\\s${MONEY_BEFORE}\\s+(\\d+(?:\\.\\d+)?)(?:\\s+${MONEY_AFTER})?(?=\\s)`),
    new RegExp(`\\s(\\d+(?:\\.\\d+)?)\\s+${MONEY_AFTER}(?=\\s)`),
    new RegExp(`\\s(\\d+(?:\\.\\d+)?)\\s+(?:ka|ki|ke|mein|main|me)(?=\\s)`),
  ];
  for (const re of moneyRes) {
    const m = s.match(re);
    if (m) {
      price = parseFloat(m[1]);
      s = s.replace(m[0], ' ');
      break;
    }
  }
  // quantity with unit: "2 kg", "1 dozen", "half kg" (already 0.5)
  const qm = s.match(new RegExp(`\\s(\\d+(?:\\.\\d+)?)\\s*(${UNIT})(?=\\s)`));
  if (qm) {
    const unit = qm[2].replace(/^kilos?$|^kilograms?$|^kgs$/, 'kg').replace(/^darjan$/, 'dozen');
    qty = `${qm[1]} ${unit}`;
    s = s.replace(qm[0], ' ');
  }
  // remaining bare numbers: at the start = count, at the end (>= 20) = price
  if (price === undefined) {
    const endNum = s.match(/\s(\d+(?:\.\d+)?)\s*$/);
    if (endNum && parseFloat(endNum[1]) >= 20) {
      price = parseFloat(endNum[1]);
      s = s.replace(endNum[0], ' ');
    }
  }
  if (!qty) {
    const startNum = s.match(/^\s*(\d+(?:\.\d+)?)\s/);
    if (startNum && parseFloat(startNum[1]) < 100) {
      qty = startNum[1];
      s = s.replace(startNum[0], ' ');
    }
  }
  // a stray number left over is noise
  s = s.replace(/\s\d+(?:\.\d+)?(?=\s)/g, ' ');
  return { text: s.trim(), price, qty };
}

function cleanName(text: string, peopleWords: Set<string>): string {
  const words = text
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(w) && !peopleWords.has(nameCanon(w)));
  return titleCase(words.join(' ').trim());
}

export function categorize(text: string): Category {
  const t = ` ${text.toLowerCase()} `;
  let best: { cat: Category; len: number } | null = null;
  for (const [cat, words] of Object.entries(CATEGORY_WORDS) as [Category, string[]][]) {
    for (const w of words) {
      if (hasWord(t, w) && (!best || w.length > best.len)) best = { cat, len: w.length };
    }
  }
  return best?.cat ?? 'Other';
}

function pickCategory(items: ParsedItem[], whole: string): Category {
  const counts = new Map<Category, number>();
  for (const it of items) {
    const c = categorize(it.name);
    if (c !== 'Other') counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  if (counts.size) return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return categorize(whole);
}

export function parseSpeech(raw: string, people: Person[] = []): Parsed {
  const text = normalize(raw);
  const warnings: string[] = [];

  // who: "paid by Ali", "Ali ne", "Ammi needs", "bhabi ne diye"
  const who = findPerson(text, people);
  const personId = who.id;
  const peopleWords = new Set(people.flatMap((p) => nameWords(p.name)));
  if (who.ambiguous) {
    const names = who.ambiguous.map((id) => people.find((p) => p.id === id)!.name).join(' or ');
    warnings.push(`Which one: ${names}? Tap the right name below.`);
  }

  const urgent = URGENT_WORDS.some((w) => hasWord(text, w));
  const saysBought = BOUGHT_WORDS.some((w) => hasWord(text, w));
  const saysNeed = NEED_WORDS.some((w) => hasWord(text, w));
  const mentionsMoney =
    new RegExp(`(\\d\\s+${MONEY_AFTER}(\\s|$))|((^|\\s)(rs|for|pkr)\\s+\\d)`).test(text);
  let intent: Parsed['intent'] = saysBought || (mentionsMoney && !saysNeed) ? 'bought' : saysNeed ? 'need' : mentionsMoney ? 'bought' : 'need';

  // explicit grand total: "total 900", "kul 900", "sab 900 ka"
  let explicitTotal: number | null = null;
  let body = text;
  const tm = body.match(new RegExp(`(?:${TOTAL_WORDS.join('|')})\\s+(?:${MONEY_BEFORE}\\s+)?(?:${MONEY_AFTER}\\s+)?(\\d+(?:\\.\\d+)?)(?:\\s+${MONEY_AFTER})?`));
  if (tm) {
    explicitTotal = parseFloat(tm[1]);
    body = body.replace(tm[0], ' ');
  }

  const segments = body
    .split(/\s*(?:,|;|\+|&|\band\b|\baur\b|\bplus\b|\bthen\b|\bphir\b|\balso\b)\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(extractFromSegment);

  // a segment that is only a price ("... bread, 650 rupees") attaches to nothing → it's the total
  let looseTotal: number | null = null;
  const items: ParsedItem[] = [];
  for (const seg of segments) {
    const name = cleanName(seg.text, peopleWords);
    if (!name) {
      if (seg.price !== undefined) looseTotal = (looseTotal ?? 0) + seg.price;
      continue;
    }
    items.push({ name, qty: seg.qty, price: seg.price });
  }

  // no verb at all but prices next to items ("doodh 240, anday 330") → it's a purchase
  if (!saysBought && !saysNeed && items.some((i) => i.price !== undefined)) intent = 'bought';

  // "milk and bread for 650": only the last item has a price → that's the total for everything
  const priced = items.filter((i) => i.price !== undefined);
  let total: number | null = explicitTotal ?? looseTotal;
  if (items.length > 1 && priced.length === 1 && items[items.length - 1].price !== undefined && total === null) {
    total = items[items.length - 1].price!;
    delete items[items.length - 1].price;
  } else if (priced.length > 0) {
    const sum = priced.reduce((a, i) => a + (i.price ?? 0), 0);
    if (total === null) total = sum;
    if (priced.length < items.length && explicitTotal === null) warnings.push('Some items have no price. Check the total.');
    if (explicitTotal !== null && priced.length === items.length && Math.abs(sum - explicitTotal) > 0.5) {
      warnings.push(`Item prices add up to Rs ${sum}, but you said total Rs ${explicitTotal}.`);
    }
  }

  if (intent === 'bought' && total === null) warnings.push('No amount heard. Type how much you paid.');
  if (items.length === 0) warnings.push('No items heard. Add them below.');
  if (intent === 'need') items.forEach((i) => delete i.price);

  return { intent, items, total: intent === 'need' ? null : total, category: pickCategory(items, text), personId, askPerson: who.ambiguous, urgent, warnings };
}

// Same thing, different words: "Doodh" on the list should match "milk" in a purchase.
const SYNONYMS: string[][] = [
  ['milk', 'doodh', 'dudh'], ['bread', 'double roti', 'doubleroti'], ['flour', 'atta', 'aata'], ['sugar', 'cheeni', 'chini'],
  ['rice', 'chawal', 'chaawal'], ['lentils', 'daal', 'dal'], ['eggs', 'egg', 'anday', 'anda', 'ande'], ['oil', 'tel', 'cooking oil'],
  ['tea', 'chai', 'chai patti', 'patti'], ['yogurt', 'dahi'], ['butter', 'makhan'], ['salt', 'namak'], ['onion', 'onions', 'pyaz', 'piyaz'],
  ['tomato', 'tomatoes', 'tamatar'], ['potato', 'potatoes', 'aloo', 'alu'], ['meat', 'gosht'], ['chicken', 'murgi'],
  ['vegetables', 'vegetable', 'sabzi', 'sabji'], ['medicine', 'medicines', 'dawai', 'dawa'], ['soap', 'sabun'], ['garlic', 'lehsan'],
  ['ginger', 'adrak'], ['banana', 'bananas', 'kela', 'kelay'], ['apple', 'apples', 'seb'], ['fish', 'machli'],
];
const simplify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const SYN = new Map<string, string>();
for (const group of SYNONYMS) for (const w of group) SYN.set(simplify(w), simplify(group[0]));
const canon = (s: string) => SYN.get(simplify(s)) ?? simplify(s);

export function sameThing(a: string, b: string): boolean {
  const x = canon(a), y = canon(b);
  if (!x || !y) return false;
  if (x === y) return true;
  // "Milk Pack" vs "Milk": compare word by word too
  const wa = a.toLowerCase().split(/\s+/).map(canon), wb = b.toLowerCase().split(/\s+/).map(canon);
  return wa.some((w) => w.length > 2 && wb.includes(w)) || (x.length > 3 && y.length > 3 && (x.includes(y) || y.includes(x)));
}

// ---------- family names ----------
// Spelling and relation variants people say for the same person. Each group maps to its first word.
const NAME_VARIANTS: string[][] = [
  ['ammi', 'ami', 'amma', 'ammee', 'ammy', 'amee', 'ammijan', 'mama', 'mummy', 'mom', 'mother', 'walida'],
  ['abbu', 'abu', 'abba', 'baba', 'papa', 'dad', 'daddy', 'father', 'walid', 'abbujan', 'baabaa'],
  ['bhabi', 'bhabhi', 'bhaabi', 'bhabhee', 'bhabee', 'bhaabhi'],
  ['baji', 'baaji', 'bajji', 'aapi', 'appi', 'api', 'apa', 'aapa'],
  ['bhai', 'bhaii', 'bhaiya', 'bhaijan', 'bhaijaan', 'bhaee'],
  ['faiza', 'faizah', 'fiza', 'faeza', 'faiza\'s'],
  ['ahsan', 'ehsan', 'ahsen', 'ehsaan', 'ahsaan', 'ihsan'],
  ['fasieh', 'fasih', 'fasiee', 'fasie', 'fasee', 'fasi', 'faseeh', 'fasiyah'],
  ['moiz', 'moeez', 'moez', 'muiz', 'moyiz', 'moiez', 'mouiz'],
  ['ali', 'aly'],
];
const NAME_CANON = new Map<string, string>();
for (const g of NAME_VARIANTS) for (const w of g) NAME_CANON.set(w, g[0]);
const nameCanon = (w: string) => NAME_CANON.get(w.toLowerCase()) ?? w.toLowerCase();
const nameWords = (name: string) => name.toLowerCase().split(/[^a-z']+/).filter(Boolean).map(nameCanon);

/** Finds who the sentence is about. Most name words matched wins; a tie between people = ask. */
export function findPerson(text: string, people: Person[]): { id: string | null; ambiguous?: string[] } {
  const said = new Set(text.toLowerCase().split(/[^a-z']+/).filter(Boolean).map(nameCanon));
  let best = 0;
  let hits: Person[] = [];
  for (const p of people) {
    const words = nameWords(p.name);
    const score = words.filter((w) => said.has(w)).length;
    if (score === 0) continue;
    // a full-name match beats any partial one ("faiza bhabi" vs "faiza baji")
    const s = score + (score === words.length ? 0.5 : 0);
    if (s > best) { best = s; hits = [p]; }
    else if (s === best) hits.push(p);
  }
  if (hits.length === 1) return { id: hits[0].id };
  if (hits.length > 1) return { id: null, ambiguous: hits.map((p) => p.id) };
  return { id: null };
}
