export const roles = ["admin", "manager", "staff"];
export const canManage = role => role === "admin" || role === "manager";
export function londonDay(ts) {
  const p = new Intl.DateTimeFormat("en-GB", {timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(ts));
  const get = t => p.find(x => x.type === t).value;
  return Date.parse(`${get('year')}-${get('month')}-${get('day')}T00:00:00Z`);
}
export function number(value, label, max = 1000000) {
  const n = Number(String(value).trim().replace(',', '.'));
  if (String(value).trim() === '' || !Number.isFinite(n) || n < 0 || n > max) throw new Error(`${label} must be between 0 and ${max}.`);
  return Math.round(n * 100) / 100;
}
export function text(value, label, max = 100) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error(`${label} must contain 1–${max} characters.`);
  return value.trim();
}
export function normaliseLegacy(raw) {
  if (!raw || !Array.isArray(raw.menu) || !Array.isArray(raw.ingredients) || !Array.isArray(raw.sales)) throw new Error('Choose a JSON backup from the original app.');
  if (raw.menu.length + raw.ingredients.length + raw.sales.length > 400) throw new Error('This importer supports up to 400 records. Ask for a larger migration before importing.');
  return {
    shopName:text(raw.shopName, 'Shop name', 40),
    menu:raw.menu.map((m,i) => ({name:text(m.name,'Menu name'), pricePence:Math.round(number(m.price,'Price',10000)*100),emoji:typeof m.emoji === 'string' ? m.emoji.slice(0,16) : '🍽️',sort:i})),
    ingredients:raw.ingredients.map((x,i) => ({name:text(x.name,'Ingredient'),qty:number(x.qty,'Quantity'),unit:text(x.unit,'Unit',20),lowAt:number(x.lowAt,'Low-stock threshold'),sort:i})),
    sales:raw.sales.map(s => {
      if (!Number.isFinite(s.ts) || s.ts < 0 || s.ts > Date.now()) throw new Error('Backup contains an invalid sale date.');
      return {name:text(s.name,'Sale name'),pricePence:Math.round(number(s.price,'Price',10000)*100),ts:s.ts};
    })
  };
}
