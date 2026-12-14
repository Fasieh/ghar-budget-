export const CATEGORIES = [
  { name: 'Grocery', icon: '🛒' },
  { name: 'Utilities', icon: '💡' },
  { name: 'Medicine', icon: '💊' },
  { name: 'School', icon: '🎒' },
  { name: 'Fuel', icon: '⛽' },
  { name: 'Transport', icon: '🛺' },
  { name: 'Household', icon: '🧴' },
  { name: 'Food Out', icon: '🍔' },
  { name: 'Clothes', icon: '👕' },
  { name: 'Other', icon: '📦' },
] as const;

export type Category = (typeof CATEGORIES)[number]['name'];

export const iconFor = (c: string) => CATEGORIES.find((x) => x.name === c)?.icon ?? '📦';

// English + Roman Urdu words people actually say. Lower-case, matched as whole words.
export const CATEGORY_WORDS: Record<Category, string[]> = {
  Grocery: [
    'milk', 'doodh', 'dudh', 'bread', 'double roti', 'roti', 'atta', 'aata', 'flour', 'oil', 'tel', 'ghee', 'sugar', 'cheeni', 'chini',
    'rice', 'chawal', 'chaawal', 'daal', 'dal', 'lentils', 'sabzi', 'sabji', 'vegetables', 'vegetable', 'fruit', 'fruits', 'phal',
    'eggs', 'egg', 'anday', 'anda', 'ande', 'chicken', 'murgi', 'gosht', 'meat', 'mutton', 'beef', 'qeema', 'keema', 'fish', 'machli',
    'tea', 'chai', 'patti', 'yogurt', 'dahi', 'butter', 'makhan', 'cheese', 'salt', 'namak', 'masala', 'spices', 'onion', 'onions',
    'pyaz', 'piyaz', 'tomato', 'tomatoes', 'tamatar', 'potato', 'potatoes', 'aloo', 'alu', 'garlic', 'lehsan', 'ginger', 'adrak',
    'banana', 'bananas', 'kela', 'kelay', 'apple', 'apples', 'seb', 'grocery', 'groceries', 'rashan', 'ration', 'biscuits', 'water bottle',
    'coffee', 'jam', 'honey', 'shehad', 'besan', 'maida', 'suji', 'sooji', 'cornflakes', 'noodles', 'ketchup', 'mirch', 'dhania',
  ],
  Utilities: [
    'bijli', 'electricity', 'electric bill', 'light bill', 'gas bill', 'sui gas', 'water bill', 'pani ka bill', 'internet', 'wifi',
    'ptcl', 'bill', 'load', 'balance', 'mobile package', 'package', 'cable', 'utility', 'utilities',
  ],
  Medicine: [
    'medicine', 'medicines', 'dawai', 'dawa', 'dawaai', 'tablet', 'tablets', 'syrup', 'panadol', 'doctor', 'clinic', 'hospital',
    'pharmacy', 'chemist', 'injection', 'checkup', 'test', 'lab', 'capsule', 'drip', 'medical',
  ],
  School: [
    'school', 'fees', 'fee', 'tuition', 'books', 'book', 'kitab', 'kitaab', 'kitabein', 'copy', 'copies', 'notebook', 'uniform',
    'stationery', 'pencil', 'pen', 'bag', 'van', 'academy', 'college', 'university',
  ],
  Fuel: ['petrol', 'diesel', 'fuel', 'cng', 'lpg', 'cylinder', 'mobil oil', 'engine oil'],
  Transport: ['rickshaw', 'riksha', 'careem', 'uber', 'indrive', 'bykea', 'bus', 'taxi', 'fare', 'kiraya', 'parking', 'toll', 'qingqi'],
  Household: [
    'soap', 'sabun', 'detergent', 'surf', 'shampoo', 'toothpaste', 'brush', 'tissue', 'tissues', 'bleach', 'phenyl', 'harpic',
    'cleaning', 'safai', 'bulb', 'battery', 'batteries', 'dishwash', 'vim', 'lux', 'broom', 'jharu', 'repair', 'plumber', 'electrician',
  ],
  'Food Out': ['pizza', 'burger', 'shawarma', 'biryani', 'restaurant', 'hotel', 'takeaway', 'foodpanda', 'dinner out', 'lunch out', 'samosa', 'pakora'],
  Clothes: ['clothes', 'kapray', 'kapre', 'kapde', 'shoes', 'joote', 'jootay', 'suit', 'shirt', 'dress', 'tailor', 'darzi', 'stitching', 'silai'],
  Other: [],
};
