import { describe, expect, it } from 'vitest';
import { parseSpeech, normalize, sameThing } from './parser';

const people = [
  { id: 'abbu', name: 'Abbu' },
  { id: 'ammi', name: 'Ammi' },
  { id: 'ali', name: 'Ali' },
];
const names = (p: ReturnType<typeof parseSpeech>) => p.items.map((i) => i.name);

describe('normalize', () => {
  it('handles thousands and currency', () => {
    expect(normalize('2 hazar 500')).toBe('2500');
    expect(normalize('Rs. 1,200')).toBe('rs 1200');
    expect(normalize('1.5k')).toBe('1500');
    expect(normalize('half kg')).toBe('0.5 kg');
    expect(normalize('۶۵۰ rupay')).toBe('650 rupay');
  });
});

describe('parseSpeech', () => {
  it('combined total is not split across items', () => {
    const p = parseSpeech('bought 2 kg milk and bread for 650', people);
    expect(p.intent).toBe('bought');
    expect(names(p)).toEqual(['Milk', 'Bread']);
    expect(p.items[0].qty).toBe('2 kg');
    expect(p.items.every((i) => i.price === undefined)).toBe(true);
    expect(p.total).toBe(650);
    expect(p.category).toBe('Grocery');
  });

  it('per item prices sum to total', () => {
    const p = parseSpeech('doodh 240, anday 1 dozen 330 aur double roti 150', people);
    expect(p.intent).toBe('bought');
    expect(names(p)).toEqual(['Doodh', 'Anday', 'Double Roti']);
    expect(p.items.map((i) => i.price)).toEqual([240, 330, 150]);
    expect(p.total).toBe(720);
  });

  it('roman urdu purchase with payer', () => {
    const p = parseSpeech('Ali ne petrol dalwaya 3000 rupay ka', people);
    expect(p.intent).toBe('bought');
    expect(p.total).toBe(3000);
    expect(p.category).toBe('Fuel');
    expect(p.personId).toBe('ali');
  });

  it('need request with requester and urgency', () => {
    const p = parseSpeech('Ammi needs atta and cooking oil urgently', people);
    expect(p.intent).toBe('need');
    expect(names(p)).toEqual(['Atta', 'Cooking Oil']);
    expect(p.personId).toBe('ammi');
    expect(p.urgent).toBe(true);
    expect(p.total).toBeNull();
  });

  it('urdu need phrasing', () => {
    const p = parseSpeech('cheeni aur chai ki patti chahiye', people);
    expect(p.intent).toBe('need');
    expect(names(p)).toEqual(['Cheeni', 'Chai Patti']);
  });

  it('bill payment', () => {
    const p = parseSpeech('paid bijli ka bill 8,450', people);
    expect(p.intent).toBe('bought');
    expect(p.total).toBe(8450);
    expect(p.category).toBe('Utilities');
  });

  it('explicit total wins', () => {
    const p = parseSpeech('bought panadol 120, syrup 280, total 400', people);
    expect(p.total).toBe(400);
    expect(p.category).toBe('Medicine');
    expect(p.warnings).toEqual([]);
  });

  it('warns when no amount', () => {
    const p = parseSpeech('bought eggs and bread', people);
    expect(p.intent).toBe('bought');
    expect(p.total).toBeNull();
    expect(p.warnings.join(' ')).toMatch(/No amount/);
  });

  it('thousands spoken', () => {
    const p = parseSpeech('school fees di 12 hazar', people);
    expect(p.total).toBe(12000);
    expect(p.category).toBe('School');
    expect(names(p)).toEqual(['School Fees']);
  });

  it('price with for and rupees', () => {
    const p = parseSpeech('I got 5 kg aata for rs 1,150', people);
    expect(p.total).toBe(1150);
    expect(p.items).toEqual([{ name: 'Aata', qty: '5 kg', price: 1150 }]);
  });
});

describe('sameThing', () => {
  it('matches urdu and english names', () => {
    expect(sameThing('Doodh', 'Milk')).toBe(true);
    expect(sameThing('Double Roti', 'bread')).toBe(true);
    expect(sameThing('Cooking Oil', 'Oil')).toBe(true);
    expect(sameThing('Atta', 'Cheeni')).toBe(false);
  });
});

describe('family names', () => {
  const fam = ['Fasieh', 'Faiza Bhabi', 'Faiza Baji', 'Ahsan Bhai', 'Baba', 'Ami', 'Moiz'].map((n) => ({ id: n, name: n }));
  const who = (t: string) => parseSpeech(t, fam);
  it('matches spelling and relation variants', () => {
    expect(who('ammi needs atta').personId).toBe('Ami');
    expect(who('abbu ne bijli ka bill diya 9000').personId).toBe('Baba');
    expect(who('papa paid 500 for petrol').personId).toBe('Baba');
    expect(who('bhabhi ne doodh liya 240').personId).toBe('Faiza Bhabi');
    expect(who('aapi needs shampoo').personId).toBe('Faiza Baji');
    expect(who('ehsan bhai ne petrol dalwaya 3000').personId).toBe('Ahsan Bhai');
    expect(who('bhai ne petrol dalwaya 3000').personId).toBe('Ahsan Bhai');
    expect(who('moez bought eggs for 330').personId).toBe('Moiz');
    expect(who('fasih ne sabzi li 400').personId).toBe('Fasieh');
  });
  it('full name beats a partial one', () => {
    expect(who('faiza bhabi ne dahi li 180').personId).toBe('Faiza Bhabi');
    expect(who('faiza baji needs dawai').personId).toBe('Faiza Baji');
  });
  it('asks when only "Faiza" is said', () => {
    const p = who('faiza ne cheeni li 300');
    expect(p.personId).toBeNull();
    expect(p.askPerson?.sort()).toEqual(['Faiza Baji', 'Faiza Bhabi']);
    expect(p.warnings.join(' ')).toMatch(/Which one/);
  });
  it('names never end up as items', () => {
    const p = who('bhabhi ne doodh liya 240');
    expect(p.items.map((i) => i.name)).toEqual(['Doodh']);
    expect(who('ammi needs atta and cheeni').items.map((i) => i.name)).toEqual(['Atta', 'Cheeni']);
  });
  it('no name means the speaker', () => {
    expect(who('bought milk for 240').personId).toBeNull();
  });
});
