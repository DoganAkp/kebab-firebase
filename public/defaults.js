export const DEFAULT_DATA = {
  shopName: "Kebab House",
  menu: [
    { id: "m1", name: "Döner Kebab",   price: 8.5,  emoji: "🥙" },
    { id: "m2", name: "Chicken Kebab", price: 8.0,  emoji: "🍗" },
    { id: "m3", name: "Mixed Kebab",   price: 10.0, emoji: "🍢" },
    { id: "m4", name: "Döner Wrap",    price: 7.0,  emoji: "🌯" },
    { id: "m5", name: "Chicken Wrap",  price: 6.5,  emoji: "🌯" },
    { id: "m6", name: "Chips",         price: 3.0,  emoji: "🍟" },
    { id: "m7", name: "Salad Box",     price: 5.0,  emoji: "🥗" },
    { id: "m8", name: "Can of Drink",  price: 1.5,  emoji: "🥤" }
  ],
  ingredients: [
    { id: "i1",  name: "Döner meat",     qty: 20, unit: "kg",   lowAt: 5 },
    { id: "i2",  name: "Chicken",        qty: 15, unit: "kg",   lowAt: 5 },
    { id: "i3",  name: "Pitta bread",    qty: 60, unit: "pcs",  lowAt: 20 },
    { id: "i4",  name: "Wraps",          qty: 40, unit: "pcs",  lowAt: 15 },
    { id: "i5",  name: "Salad mix",      qty: 8,  unit: "kg",   lowAt: 3 },
    { id: "i6",  name: "Tomatoes",       qty: 6,  unit: "kg",   lowAt: 2 },
    { id: "i7",  name: "Onions",         qty: 10, unit: "kg",   lowAt: 3 },
    { id: "i8",  name: "Garlic sauce",   qty: 6,  unit: "btl",  lowAt: 2 },
    { id: "i9",  name: "Chilli sauce",   qty: 5,  unit: "btl",  lowAt: 2 },
    { id: "i10", name: "Chips (frozen)", qty: 12, unit: "bags", lowAt: 4 },
    { id: "i11", name: "Cooking oil",    qty: 10, unit: "L",    lowAt: 3 },
    { id: "i12", name: "Drink cans",     qty: 48, unit: "pcs",  lowAt: 12 }
  ],
  sales: [] /* { id, name, price, ts } */
};
