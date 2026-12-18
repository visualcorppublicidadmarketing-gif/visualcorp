import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShoppingCart,
  Trash2,
  X,
  Copy,
  MessageCircle,
  Printer,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { copyTextToClipboard } from '../../lib/whatsapp';
import {
  saveProductCartHandoff,
  productCartScope,
  type ProductCartHandoffLine,
} from '../../lib/productCartHandoff';
import { useEditorial } from './Editorial';
import { amount, type Good, type Product } from './domain';
import './cart.css';

export const money = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(
    n,
  );

type Selection = {
  g: Good;
  p: Product;
  qty: number;
  width?: number;
  height?: number;
};
type Entry = {
  key: string;
  slug: string;
  sku: string;
  qty: string;
  width: string;
  height: string;
};
type CartContextValue = {
  add: (
    g: Good,
    p: Product,
    qty: number,
    width?: number,
    height?: number,
  ) => boolean;
  addMany: (lines: Selection[]) => boolean;
  open: () => void;
  count: number;
};
const CartContext = createContext<CartContextValue | null>(null);
const MAX_LINES = 40;
export function useCart() {
  const cart = useContext(CartContext);
  if (!cart) throw new Error('Product catalog cart provider is missing');
  return cart;
}

function quantityBoundaries(p: Product, w: number, h: number) {
  const pieceArea = p.mode === 'area' ? (w * h) / 10000 : 1;
  if (!(pieceArea > 0 && Number.isFinite(pieceArea))) return [];
  const boundaries = p.tiers.flatMap((tier) => [
    Math.ceil(Number(tier.min_qty) / pieceArea),
    tier.max_qty == null
      ? NaN
      : Math.floor(Number(tier.max_qty) / pieceArea) + 1,
  ]);
  return [...new Set([1, ...boundaries])]
    .filter((n) => Number.isSafeInteger(n) && n > 0)
    .sort((a, b) => a - b);
}

const exactLot = (p: Product) =>
  p.priceBasis === 'total' ||
  (['SV170', 'SV171', 'SV173', 'SV174'].includes(p.sku) &&
    !p.customOptions?.quantity_pricing);

export function nextSavings(
  g: Good,
  p: Product,
  qty: number,
  w: number,
  h: number,
) {
  const current = amount(g, p, qty, w, h);
  if (!current) return null;
  for (const n of quantityBoundaries(p, w, h)) {
    if (n <= qty) continue;
    const total = amount(g, p, n, w, h);
    if (total && total / n < current / qty - 0.000001) {
      return {
        qty: n,
        total,
        savingsPercent: Math.round(100 * (1 - total / n / (current / qty))),
      };
    }
  }
  return null;
}

export function quantityForBudget(
  g: Good,
  p: Product,
  budget: number,
  w: number,
  h: number,
) {
  if (!(budget > 0 && Number.isFinite(budget))) return null;
  const bounds = quantityBoundaries(p, w, h);
  let best: { qty: number; total: number } | null = null;
  for (const [i, min] of bounds.entries()) {
    const price = amount(g, p, min, w, h);
    if (!price || price > budget) continue;
    const max = exactLot(p)
      ? min
      : Math.min(
          Number.MAX_SAFE_INTEGER,
          (bounds[i + 1] ?? Infinity) - 1,
          Math.floor(budget / (price / min) + 1e-8),
        );
    if (max < min) continue;
    const total = amount(g, p, max, w, h);
    if (total && total <= budget + 1e-8 && (!best || max > best.qty))
      best = { qty: max, total };
  }
  return best;
}

function loadEntries(key: string, goods: Good[]): Entry[] {
  if (!key) return [];
  try {
    const raw = JSON.parse(sessionStorage.getItem(key) || '[]');
    return Array.isArray(raw)
      ? raw
          .filter(
            (row) =>
              row &&
              ['key', 'slug', 'sku', 'qty', 'width', 'height'].every(
                (field) => typeof row[field] === 'string',
              ) &&
              goods.some(
                (g) => g.slug === row.slug && g.skus.includes(row.sku),
              ),
          )
          .slice(0, MAX_LINES)
      : [];
  } catch {
    return [];
  }
}
export function openProforma(
  rows: { name: string; detail: string; total: number }[],
  subtotal: number,
  client?: string,
  title = 'Proforma preliminar',
) {
  const popup = window.open('', '_blank');
  if (!popup) return false;
  popup.opener = null;
  const doc = popup.document;
  doc.title = title + ' · Visual Corp';
  const style = doc.createElement('style');
  style.textContent =
    'body{font:15px/1.5 system-ui,sans-serif;color:#222;margin:40px auto;max-width:760px;padding:0 16px}h1{margin-bottom:0}table{width:100%;border-collapse:collapse;overflow-wrap:anywhere}td,th{padding:12px 6px;text-align:left;border-bottom:1px solid #ccc}td:last-child,th:last-child{text-align:right}footer{text-align:right;margin:20px 0}@media print{body{margin:0}button{display:none}}';
  doc.head.append(style);
  function append(tag: string, value: string, parent: HTMLElement = doc.body) {
    const node = doc.createElement(tag);
    node.textContent = value;
    parent.append(node);
    return node;
  }
  append('h1', 'Visual Corp');
  append('p', title + ' · ' + new Date().toLocaleDateString('es-EC'));
  if (client?.trim()) append('p', 'Cliente · ' + client.trim());
  const table = doc.createElement('table');
  doc.body.append(table);
  const header = table.insertRow();
  ['Producto', 'Cantidad y medidas', 'Importe'].forEach((label) =>
    append('th', label, header),
  );
  for (const row of rows) {
    const tr = table.insertRow();
    [row.name, row.detail, money(row.total)].forEach((value) =>
      append('td', value, tr),
    );
  }
  append('footer', 'Subtotal estimado · ' + money(subtotal));
  append(
    'p',
    'Valores preliminares en USD. IVA, acabados, instalación y entrega sujetos a confirmación.',
  );
  const printButton = append('button', 'Imprimir / Guardar como PDF');
  printButton.addEventListener('click', () => popup.print());
  popup.focus();
  return true;
}

export function CartProvider({
  catalog,
  children,
}: {
  catalog: Map<string, Product>;
  children: ReactNode;
}) {
  const auth = useAuth();
  const scope = productCartScope(
    auth.organizationId,
    auth.user?.id,
    auth.branchScopes,
  );
  return (
    <ScopedCart
      key={scope}
      scope={scope}
      catalog={catalog}
      canContinue={
        auth.hasPermission('quotes', 'edit') &&
        auth.hasPermission('quotes', 'view')
      }
    >
      {children}
    </ScopedCart>
  );
}

function ScopedCart({
  catalog,
  children,
  scope,
  canContinue,
}: {
  catalog: Map<string, Product>;
  children: ReactNode;
  scope: string;
  canContinue: boolean;
}) {
  const { items: goods } = useEditorial();
  const storageKey = scope ? 'visualcorp:products-cart:v1:' + scope : '';
  const [entries, setEntries] = useState<Entry[]>(() =>
    loadEntries(storageKey, goods),
  );
  const entriesRef = useRef(entries);
  const [notice, setNotice] = useState('');
  const [show, setShow] = useState(false);
  const [prepared, setPrepared] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  useEffect(() => {
    if (!storageKey) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(entries));
    } catch {
      /* Cart remains in memory. */
    }
  }, [entries, storageKey]);
  useEffect(() => {
    const el = dialog.current;
    if (show && el && !el.open) el.showModal();
    else if (!show && el?.open) el.close();
  }, [show]);
  function replace(next: Entry[]) {
    entriesRef.current = next;
    setEntries(next);
    setPrepared(false);
    setNotice('');
  }
  function addMany(lines: Selection[]) {
    if (
      !scope ||
      !lines.length ||
      entriesRef.current.length + lines.length > MAX_LINES
    ) {
      setNotice('Puedes cotizar hasta 40 líneas por carrito.');
      setShow(true);
      return false;
    }
    const next = lines.map(({ g, p, qty, width, height }) => {
      const live = catalog.get(p.sku);
      if (live?.id !== p.id || !amount(g, live, qty, width, height))
        return null;
      return {
        key: crypto.randomUUID(),
        slug: g.slug,
        sku: p.sku,
        qty: String(qty),
        width: String(width || ''),
        height: String(height || ''),
      };
    });
    if (next.some((line) => !line)) return false;
    replace([...entriesRef.current, ...next.filter(Boolean)]);
    return true;
  }
  const rows = entries.map((entry) => {
    const good =
      goods.find((g) => g.slug === entry.slug) ??
      ({
        name: entry.slug,
        slug: entry.slug,
        skus: [],
        category: 'Ficha retirada',
      } as Good);
    const product = catalog.get(entry.sku);
    const total = amount(
      good,
      product,
      +entry.qty,
      +entry.width,
      +entry.height,
    );
    const area = product?.mode === 'area';
    return {
      entry,
      good,
      product,
      total,
      name: product?.name || good.name,
      detail:
        entry.qty +
        ' uds.' +
        (area ? ' · ' + entry.width + ' × ' + entry.height + ' cm' : ''),
      area,
    };
  });
  const valid = Boolean(
    rows.length && rows.every((row) => row.total && row.product),
  );
  const subtotal =
    rows.reduce((sum, row) => sum + Math.round((row.total || 0) * 100), 0) /
    100;
  const message = [
    'Hola, compartimos tu cotización preliminar de Visual Corp:',
    ...rows.map(
      (row, i) =>
        i +
        1 +
        '. ' +
        row.name +
        ' · ' +
        row.detail +
        ' · ' +
        money(row.total || 0),
    ),
    '',
    'Subtotal estimado: ' + money(subtotal),
    'IVA, acabados, instalación y entrega sujetos a confirmación.',
  ].join('\n');
  function edit(key: string, changes: Partial<Entry>) {
    replace(
      entriesRef.current.map((entry) =>
        entry.key === key ? { ...entry, ...changes } : entry,
      ),
    );
  }
  function continueQuote() {
    if (!valid || !canContinue || !scope) return;
    const lines: ProductCartHandoffLine[] = rows.map(
      ({ entry, product, total, area }) => ({
        productId: product!.id,
        sku: product!.sku,
        quantity: +entry.qty,
        ...(area ? { widthCm: +entry.width, heightCm: +entry.height } : {}),
        total: Math.round(total! * 100) / 100,
      }),
    );
    const token = saveProductCartHandoff(scope, lines);
    if (!token) {
      setNotice(
        'El navegador no permitió transferir el carrito. Conservamos tus productos.',
      );
      return;
    }
    setShow(false);
    navigate(
      '/operaciones/cotizador?fromProducts=' + encodeURIComponent(token),
    );
  }
  const value: CartContextValue = {
    add: (g, p, qty, width, height) => addMany([{ g, p, qty, width, height }]),
    addMany,
    count: entries.length,
    open: () => setShow(true),
  };
  return (
    <CartContext.Provider value={value}>
      {children}
      <dialog
        ref={dialog}
        className="pc-cart-sheet"
        aria-label="Carrito de cotización"
        onCancel={(event) => {
          event.preventDefault();
          setShow(false);
        }}
      >
        <header className="pc-cart-header">
          <div>
            <h2>Tu cotización</h2>
            <small>{entries.length} líneas · PVP</small>
          </div>
          <button
            type="button"
            aria-label="Cerrar carrito"
            onClick={() => setShow(false)}
          >
            <X size={20} />
          </button>
        </header>
        <div className="pc-cart-body">
          {!rows.length && (
            <p>
              Agrega productos desde sus fichas para preparar una cotización.
            </p>
          )}
          {rows.map(({ entry, good, product, name, total, area }) => {
            const next =
              product &&
              nextSavings(
                good,
                product,
                +entry.qty,
                +entry.width,
                +entry.height,
              );
            return (
              <article key={entry.key} className="pc-cart-line">
                <div className="pc-cart-title">
                  <div>
                    <strong>{name}</strong>
                    <small>{good.category}</small>
                  </div>
                  <button
                    type="button"
                    aria-label={'Quitar ' + name}
                    onClick={() =>
                      replace(
                        entriesRef.current.filter(
                          (item) => item.key !== entry.key,
                        ),
                      )
                    }
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
                <div className="pc-cart-fields">
                  <label>
                    Cantidad
                    <input
                      type="number"
                      min="1"
                      step="1"
                      inputMode="numeric"
                      value={entry.qty}
                      onChange={(e) => edit(entry.key, { qty: e.target.value })}
                    />
                  </label>
                  {area && (
                    <>
                      <label>
                        Ancho (cm)
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={entry.width}
                          onChange={(e) =>
                            edit(entry.key, { width: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Alto (cm)
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={entry.height}
                          onChange={(e) =>
                            edit(entry.key, { height: e.target.value })
                          }
                        />
                      </label>
                    </>
                  )}
                </div>
                <div className="pc-cart-title">
                  <span>
                    {total
                      ? money(total / +entry.qty) + ' / ud.'
                      : 'Verifica la tarifa y las medidas.'}
                  </span>
                  <b>{total ? money(total) : '—'}</b>
                </div>
                {next && (
                  <button
                    className="pc-cart-saving"
                    type="button"
                    onClick={() => edit(entry.key, { qty: String(next.qty) })}
                  >
                    Con {next.qty} uds. ahorras {next.savingsPercent}% por
                    unidad · {money(next.total)}
                  </button>
                )}
              </article>
            );
          })}
          {prepared && valid && (
            <label className="pc-cart-message">
              Mensaje para el cliente
              <textarea readOnly value={message} rows={7} />
            </label>
          )}
          {notice && <p role="status">{notice}</p>}
        </div>
        {entries.length > 0 && (
          <footer className="pc-cart-footer">
            <div className="pc-cart-title">
              <strong>Subtotal estimado</strong>
              <output>{valid ? money(subtotal) : '—'}</output>
            </div>
            <small>
              IVA, acabados, instalación y entrega sujetos a confirmación.
            </small>
            <div className="pc-cart-actions">
              <button
                type="button"
                disabled={!valid}
                onClick={() => setPrepared((value) => !value)}
              >
                <MessageCircle size={17} /> Preparar WhatsApp
              </button>
              <button
                type="button"
                disabled={!valid}
                onClick={async () => {
                  try {
                    await copyTextToClipboard(message);
                    setNotice('Mensaje copiado.');
                  } catch {
                    setPrepared(true);
                    setNotice('Selecciona y copia el mensaje.');
                  }
                }}
              >
                <Copy size={17} /> Copiar
              </button>
              <button
                type="button"
                disabled={!valid}
                onClick={() => {
                  if (
                    !openProforma(
                      rows.map((row) => ({
                        name: row.name,
                        detail: row.detail,
                        total: row.total!,
                      })),
                      subtotal,
                    )
                  )
                    setNotice(
                      'Permite abrir una ventana para imprimir la proforma.',
                    );
                }}
              >
                <Printer size={17} /> Proforma
              </button>
            </div>
            {canContinue && (
              <button
                type="button"
                className="pc-cart-primary"
                disabled={!valid}
                onClick={continueQuote}
              >
                Continuar al cotizador <ArrowRight size={18} />
              </button>
            )}
          </footer>
        )}
      </dialog>
    </CartContext.Provider>
  );
}

export function CartButton() {
  const { count, open } = useCart();
  return (
    <button
      type="button"
      className="pc-cart-float"
      onClick={open}
      aria-label={'Abrir carrito de cotización, ' + count + ' líneas'}
    >
      <ShoppingCart size={21} />
      <span>Carrito</span>
      <b>{count}</b>
    </button>
  );
}
