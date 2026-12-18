import { useState } from 'react';
import { amount, type Good, type Product } from './domain';
import { money, nextSavings, quantityForBudget, useCart } from './Cart';
import { ShoppingCart } from 'lucide-react';

export { money } from './Cart';
const steps = (p: Product) =>
  [
    ...new Set<number>(
      p.tiers
        .map((t) => Number(t.min_qty))
        .filter((n) => Number.isSafeInteger(n) && n > 0),
    ),
  ].sort((a, b) => a - b);
export function starting(g: Good, p?: Product) {
  if (!p) return 'Por confirmar';
  const n = steps(p)[0] || 1;
  const value = amount(g, p, n, 100, 100);
  return value
    ? money(value) +
        ' / ' +
        (p.mode === 'area' ? 'm²' : n === 1 ? 'unidad' : n + ' uds.')
    : 'Por confirmar';
}
export function ProductQuote({
  good,
  product,
  presenting = false,
}: {
  good: Good;
  product: Product;
  presenting?: boolean;
}) {
  const options = steps(product);
  const cart = useCart();
  const [budget, setBudget] = useState('');
  const [added, setAdded] = useState(false);
  // Only follow the variant minimum until the user explicitly chooses a quantity.
  const [chosenQty, setQty] = useState<string>();
  const qty = chosenQty ?? String(options[0] || 1);
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const area = product.mode === 'area';
  const total = amount(good, product, +qty, +width, +height);
  const next = nextSavings(good, product, +qty, +width, +height);
  const budgetResult = quantityForBudget(
    good,
    product,
    +budget,
    +width,
    +height,
  );
  return (
    <section className="pc-quote" aria-label="Cotizador del producto">
      <div className="pc-row">
        <strong>Cotiza tu pedido</strong>
        <small>USD</small>
      </div>
      <div className="pc-fields">
        {area && (
          <>
            <label>
              Ancho (cm)
              <input
                type="number"
                min="0.01"
                step="any"
                inputMode="decimal"
                value={width}
                onChange={(e) => setWidth(e.target.value)}
              />
            </label>
            <label>
              Alto (cm)
              <input
                type="number"
                min="0.01"
                step="any"
                inputMode="decimal"
                value={height}
                onChange={(e) => setHeight(e.target.value)}
              />
            </label>
          </>
        )}
        <label>
          Cantidad
          <input
            type="number"
            inputMode="numeric"
            min="1"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
        </label>
      </div>
      {!area && options.length > 0 && (
        <div className="pc-tiers">
          {options.map((n) => {
            const price = amount(good, product, n);
            return price ? (
              <button
                key={n}
                aria-pressed={n === +qty}
                onClick={() => setQty(String(n))}
              >
                {n} {n === 1 ? 'ud.' : 'uds.'}
                <b>{money(price)}</b>
              </button>
            ) : null;
          })}
        </div>
      )}
      <div className="pc-row">
        <span>Total estimado</span>
        <output key={total}>{total ? money(total) : '—'}</output>
      </div>
      {!total && (
        <small role="status">
          {!Number.isSafeInteger(+qty) || +qty < 1
            ? 'Ingresa una cantidad entera positiva.'
            : area && !(+width > 0 && +height > 0)
              ? 'Completa ambas medidas.'
              : 'Sin tarifa para esa cantidad. Selecciona una escala disponible.'}
        </small>
      )}
      {total && +qty > 1 && (
        <small>
          {money(total / +qty)} por unidad aprox. · {qty} unidades
        </small>
      )}
      {area && total && (
        <small>
          Superficie total ·{' '}
          {Number(((+width * +height * +qty) / 10000).toFixed(4))} m²
        </small>
      )}
      {next && (
        <button
          type="button"
          className="pc-cart-saving"
          onClick={() => setQty(String(next.qty))}
        >
          Con {next.qty} uds. ahorras {next.savingsPercent}% por unidad ·{' '}
          {money(next.total)}
        </button>
      )}
      <div className="pc-quote-budget">
        <label>
          ¿Cuántas unidades entran en mi presupuesto?
          <input
            type="number"
            min="0.01"
            step="0.01"
            inputMode="decimal"
            value={budget}
            placeholder="Presupuesto USD"
            onChange={(e) => setBudget(e.target.value)}
          />
        </label>
        {+budget > 0 &&
          (budgetResult ? (
            <button
              type="button"
              onClick={() => setQty(String(budgetResult.qty))}
            >
              Usar {budgetResult.qty} uds. · {money(budgetResult.total)}
            </button>
          ) : (
            <small>
              Sin cantidad disponible para ese presupuesto y medidas.
            </small>
          ))}
      </div>
      {!presenting && (
        <>
          <button
            type="button"
            className="pc-cart-primary"
            disabled={!total}
            onClick={() => {
              if (cart.add(good, product, +qty, +width, +height)) {
                setAdded(true);
                cart.open();
              }
            }}
          >
            <ShoppingCart size={18} /> Añadir a cotización
          </button>
          {added && <small role="status">Producto agregado al carrito.</small>}
        </>
      )}
    </section>
  );
}
