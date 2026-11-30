

type Stock = Record<string, { price_cents?: number; soldOut?: boolean }> | { error?: string } | null;

const isMap = (data: Stock): data is Record<string, { price_cents?: number; soldOut?: boolean }> =>
  !!data && !('error' in data);

export function applyPrices(data: Stock) {
  if (!isMap(data)) return;
  document.querySelectorAll<HTMLElement>('[data-price]').forEach((el) => {
    const cents = data[el.dataset.price!]?.price_cents;
    if (typeof cents !== 'number') return;
    const eur = cents / 100;
    const n = Number.isInteger(eur) ? String(eur) : eur.toFixed(2);
    const amount = el.dataset.priceStyle === 'prefix' ? `€${n}` : `${n}€`;
    const text = el.dataset.priceLead ? `${el.dataset.priceLead} ${amount}` : amount;
    if (el.textContent === text) return;
    el.textContent = text;

    el.classList.remove('price-swap');
    void el.offsetWidth;
    el.classList.add('price-swap');
    el.addEventListener('animationend', () => el.classList.remove('price-swap'), { once: true });
  });
}

const NOTES: Record<string, string> = {
  soon: 'Checkout opens soon.',
  soldout: 'Sold out.',
  error: 'Checkout is not available right now. Please try again later.',
};
export function applyDetailBuy(button: HTMLButtonElement, data: Stock) {
  const slug = button.dataset.buy || '';
  const row = isMap(data) ? data[slug] : undefined;
  const sold = Boolean(row?.soldOut);
  const verb = button.querySelector<HTMLElement>('[data-buy-verb]');
  const rest = button.querySelector<HTMLElement>('[data-buy-rest]');
  if (verb) verb.textContent = sold ? 'Sold out' : 'Buy';
  if (rest) rest.hidden = sold;
  button.disabled = sold;
  if (sold) button.setAttribute('aria-disabled', 'true');
  else button.removeAttribute('aria-disabled');
  applyPrices(data);
}

export function showBuyNote() {
  const el = document.querySelector<HTMLElement>('[data-buy-note]');
  const key = new URL(location.href).searchParams.get('checkout') || '';
  if (!el || !NOTES[key]) return;
  el.textContent = NOTES[key];
  el.hidden = false;
  el.setAttribute('role', 'status');
}
