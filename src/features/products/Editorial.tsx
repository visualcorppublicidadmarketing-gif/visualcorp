import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ChartNoAxesColumn,
  ImagePlus,
  Pencil,
  Plus,
  Settings2,
  Star,
  X,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { optimizeCommercialImage } from '../../lib/commercialAssets';
import { extendCatalogGoods, type Good, type Product } from './domain';
import {
  type EditorialGood,
  type EditorialPayload,
  editorialPayload,
  emptyEditorial,
  emptyPrivate,
  mergeEditorial,
  privatePayload,
  slugify,
  webMedia,
} from './EditorialModel';
import { useEditorialRow } from './EditorialRepository';
import './editorial.css';

function localValue<T>(
  key: string,
  parse: (value: unknown) => T,
  fallback: T,
): T {
  try {
    return parse(JSON.parse(localStorage.getItem(key) || 'null'));
  } catch {
    return fallback;
  }
}
function viewCounts(key: string): Record<string, number> {
  return localValue(
    key,
    (value) =>
      Object.fromEntries(
        Object.entries(value as Record<string, number>).filter(
          ([slug, count]) =>
            slugify(slug) === slug && Number.isSafeInteger(count) && count >= 0,
        ),
      ),
    {},
  );
}

function useStateController(catalog: Map<string, Product>) {
  const auth = useAuth();
  const org = auth.organizationId;
  const readable = Boolean(
    org &&
    auth.user &&
    !auth.loading &&
    !auth.accessError &&
    auth.workAccessOpen &&
    auth.hasPermission('quotes', 'view'),
  );
  const adminProfile = auth.branchScopes.length
    ? auth.branchScopes.some(
        (scope) =>
          scope.branch_id === null &&
          ['owner', 'admin', 'super_admin', 'superadmin'].includes(
            scope.profile_key,
          ),
      )
    : auth.profiles.some((profile) =>
        ['owner', 'admin', 'super_admin', 'superadmin'].includes(profile.key),
      );
  const canEdit =
    readable &&
    adminProfile &&
    auth.hasPermission('catalog_admin', 'edit', null);
  const remote = useEditorialRow(
    'product_editorial',
    org,
    readable,
    emptyEditorial,
    editorialPayload,
  );
  const internal = useEditorialRow(
    'product_editorial_private',
    org,
    canEdit,
    emptyPrivate,
    privatePayload,
  );
  const localKey = 'visualcorp:editorial:local:v1:' + org;
  const viewsKey = 'visualcorp:editorial:views:v1:' + org;
  const [local, setLocal] = useState(() =>
    localValue(localKey, editorialPayload, emptyEditorial),
  );
  const [views, setViews] = useState(() => viewCounts(viewsKey));
  const lastView = useRef({ slug: '', time: 0 });

  useEffect(() => {
    setLocal(localValue(localKey, editorialPayload, emptyEditorial));
    setViews(viewCounts(viewsKey));
    lastView.current = { slug: '', time: 0 };
  }, [localKey, viewsKey]);

  const stored = remote.available ? remote.payload : local;
  const items = useMemo(
    () => extendCatalogGoods(mergeEditorial(stored.items), catalog),
    [stored, catalog],
  );
  const recordView = useCallback(
    (slug: string) => {
      if (
        !readable ||
        !slug ||
        (lastView.current.slug === slug &&
          Date.now() - lastView.current.time < 2000)
      )
        return;
      lastView.current = { slug, time: Date.now() };
      const next = viewCounts(viewsKey);
      next[slug] = (next[slug] || 0) + 1;
      try {
        localStorage.setItem(viewsKey, JSON.stringify(next));
      } catch {
        /* Statistics remain available in this session. */
      }
      setViews(next);
    },
    [readable, viewsKey],
  );

  const save = async (payload: EditorialPayload, localOnly = false) => {
    if (!canEdit) throw new Error('Sin permiso de administración editorial.');
    const validated = editorialPayload(payload);
    if (localOnly) {
      if (remote.available)
        throw new Error(
          'La sincronización está disponible. Guarda en el servidor.',
        );
      localStorage.setItem(localKey, JSON.stringify(validated));
      setLocal(validated);
    } else {
      await remote.save(validated);
    }
  };
  const saveNote = async (slug: string, note: string) => {
    if (!canEdit) throw new Error('Sin permiso para editar notas internas.');
    await internal.save({
      version: 1,
      notes: { ...internal.payload.notes, [slug]: note.trim() },
    });
  };
  return {
    items,
    recordView,
    catalog,
    canEdit,
    views,
    stored,
    local,
    save,
    saveNote,
    notes: canEdit && internal.available ? internal.payload.notes : {},
    remote,
    internal,
    loading: remote.loading,
  };
}

const Context = createContext<ReturnType<typeof useStateController> | null>(
  null,
);
export function EditorialProvider({
  catalog,
  children,
}: {
  catalog: Map<string, Product>;
  children: ReactNode;
}) {
  const auth = useAuth();
  return (
    <EditorialSession
      key={String(auth.organizationId) + ':' + String(auth.user?.id)}
      catalog={catalog}
    >
      {children}
    </EditorialSession>
  );
}
function EditorialSession({
  catalog,
  children,
}: {
  catalog: Map<string, Product>;
  children: ReactNode;
}) {
  return (
    <Context.Provider value={useStateController(catalog)}>
      {children}
    </Context.Provider>
  );
}
export function useEditorial() {
  const context = useContext(Context);
  if (!context) throw new Error('EditorialProvider no está montado.');
  return context;
}

const blank = (): EditorialGood => ({
  slug: '',
  name: '',
  category: '',
  group: '',
  skus: [],
  text: '',
  guide: '',
  photos: [],
  media: [],
  videos: [],
  specs: [],
  collection: '',
  featured: false,
});
const lines = (s: string) =>
  s
    .split(/\r?\n/)
    .map((v) => v.trim())
    .filter(Boolean);
const message = (error: unknown) =>
  String((error as Error)?.message || 'No se pudo completar el guardado.');
function download(payload: EditorialPayload) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'fichas-editoriales.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}
async function imageData(file: File): Promise<string> {
  const optimized = await optimizeCommercialImage(file);
  if (
    !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(
      optimized.type,
    )
  )
    throw new Error('Selecciona una fotografía PNG, JPEG, WebP o GIF.');
  if (optimized.size > 800_000)
    throw new Error(
      'Usa una imagen optimizada de hasta 800 KB o un enlace HTTPS.',
    );
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer la fotografía.'));
    reader.readAsDataURL(optimized);
  });
}

function EditorPanel({ close }: { close: () => void }) {
  const e = useEditorial();
  const [current, setCurrent] = useState('');
  const [draft, setDraft] = useState<EditorialGood>(blank);
  const [privateNote, setPrivateNote] = useState('');
  const [needle, setNeedle] = useState('');
  const [filter, setFilter] = useState('');
  const [tab, setTab] = useState<'editor' | 'stats'>('editor');
  const [feedback, setFeedback] = useState('');
  const [isError, setIsError] = useState(false);
  const [uploading, setUploading] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [mediaInput, setMediaInput] = useState('');
  const [videoInput, setVideoInput] = useState('');
  const [specText, setSpecText] = useState('');
  const busy = e.remote.saving || e.internal.saving || uploading;
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (!e.canEdit) close();
  }, [e.canEdit, close]);

  function select(item?: EditorialGood) {
    setCurrent(item?.slug || '');
    setDraft(item ? { ...blank(), ...item } : blank());
    setSpecText(item?.specs?.join('\n') || '');
    setPrivateNote(item ? e.notes[item.slug] || '' : '');
    setNeedle('');
    setFeedback('');
    setMediaInput('');
    setVideoInput('');
  }
  function edit<K extends keyof EditorialGood>(
    key: K,
    value: EditorialGood[K],
  ) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }
  function status(text: string, failed = false) {
    setIsError(failed);
    setFeedback(text);
  }
  function buildPayload() {
    const slug = current || slugify(draft.name);
    if (!current && e.items.some((item) => item.slug === slug))
      throw new Error(
        'Ya existe una ficha con ese nombre. Cambia el nombre o edita la ficha existente.',
      );
    const invalid = draft.skus.filter((sku) => !e.catalog.has(sku));
    if (invalid.length)
      throw new Error('SKU fuera del catálogo central: ' + invalid.join(', '));
    const item = {
      ...draft,
      slug,
      specs: lines(specText),
      createdAt: current ? draft.createdAt : new Date().toISOString(),
    };
    const items = [...e.stored.items.filter((x) => x.slug !== slug), item];
    return editorialPayload({ version: 1, items });
  }
  async function save(localOnly: boolean) {
    try {
      const payload = buildPayload();
      await e.save(payload, localOnly);
      const slug = current || slugify(draft.name);
      const saved = payload.items.find((item) => item.slug === slug)!;
      setCurrent(slug);
      setDraft(saved);
      status(
        localOnly
          ? 'Guardado únicamente en este navegador.'
          : 'Ficha sincronizada.',
      );
    } catch (error) {
      status(message(error), true);
    }
  }
  async function importFile(file?: File) {
    if (!file) return;
    try {
      const imported = editorialPayload(JSON.parse(await file.text()));
      for (const item of imported.items) {
        const unknown = item.skus.filter((sku) => !e.catalog.has(sku));
        if (unknown.length)
          throw new Error(
            item.name +
              ': SKU fuera del catálogo central: ' +
              unknown.join(', '),
          );
      }
      const map = new Map(e.stored.items.map((item) => [item.slug, item]));
      imported.items.forEach((item) => map.set(item.slug, item));
      await e.save(
        { version: 1, items: [...map.values()] },
        !e.remote.available,
      );
      select();
      status(
        e.remote.available
          ? 'Fichas importadas y sincronizadas.'
          : 'Fichas importadas al navegador.',
      );
    } catch (error) {
      status(message(error), true);
    }
  }
  function addMedia(kind: 'media' | 'videos', value: string) {
    if (!webMedia(value.trim()))
      return status('Introduce un enlace HTTPS válido.', true);
    edit(kind, [...new Set([...(draft[kind] || []), value.trim()])]);
    kind === 'media' ? setMediaInput('') : setVideoInput('');
  }

  const matchingSkus = [...e.catalog.values()]
    .filter(
      (p) =>
        (p.sku + ' ' + p.name).toLowerCase().includes(needle.toLowerCase()) &&
        !draft.skus.includes(p.sku),
    )
    .slice(0, 25);
  const filtered = e.items.filter((item) =>
    (item.name + ' ' + item.category + ' ' + item.skus.join(' '))
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  const stats = [...e.items].sort(
    (a, b) => (e.views[b.slug] || 0) - (e.views[a.slug] || 0),
  );
  return (
    <dialog className="ed-dialog" ref={dialog} onClose={close} onCancel={close}>
      <div className="ed-shell">
        <header className="ed-header">
          <div>
            <span className="pc-tag">CATÁLOGO EDITORIAL</span>
            <h2>Administrar productos</h2>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Cerrar administración"
          >
            <X size={20} />
          </button>
        </header>
        <div className="ed-status" role="status">
          <strong>
            {e.remote.loading
              ? 'Sincronizando…'
              : e.remote.available
                ? 'Conectado al catálogo editorial'
                : 'Edición local disponible'}
          </strong>
          <small>
            {e.remote.available
              ? 'Las fichas se comparten con el equipo. Las tarifas se consultan en el catálogo central.'
              : 'Los cambios locales se limitan a este navegador. Exporta las fichas para transferirlas.'}
          </small>
        </div>
        <div className="ed-toolbar">
          <button
            aria-pressed={tab === 'editor'}
            onClick={() => setTab('editor')}
          >
            <Pencil size={16} /> Fichas
          </button>
          <button
            aria-pressed={tab === 'stats'}
            onClick={() => setTab('stats')}
          >
            <ChartNoAxesColumn size={16} /> Estadísticas
          </button>
          <button
            disabled={busy || e.remote.loading}
            onClick={() => e.remote.reload()}
          >
            Sincronizar
          </button>
          <button disabled={busy} onClick={() => download(e.stored)}>
            Exportar fichas
          </button>
          {e.remote.available && e.local.items.length > 0 && (
            <button onClick={() => download(e.local)}>
              Exportar copia local
            </button>
          )}
          <label className="ed-file">
            Importar fichas{' '}
            <input
              type="file"
              accept=".json,application/json"
              disabled={busy || e.remote.loading}
              onChange={(event) => {
                void importFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </label>
        </div>
        {feedback && (
          <div
            role={isError ? 'alert' : 'status'}
            className={'ed-feedback ' + (isError ? 'ed-error' : '')}
          >
            {feedback}
          </div>
        )}
        {tab === 'stats' ? (
          <section className="ed-stats">
            <h3>Actividad en este navegador</h3>
            <div className="ed-metrics">
              <article>
                <small>Fichas</small>
                <strong>{e.items.length}</strong>
              </article>
              <article>
                <small>Destacadas</small>
                <strong>
                  {e.items.filter((item) => item.featured).length}
                </strong>
              </article>
              <article>
                <small>Vistas locales</small>
                <strong>
                  {Object.values(e.views).reduce((a, b) => a + b, 0)}
                </strong>
              </article>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>Vistas</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.map((item) => (
                    <tr key={item.slug}>
                      <td>{item.name}</td>
                      <td>{e.views[item.slug] || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <div className="ed-grid">
            <aside className="ed-list">
              <button className="ed-primary" onClick={() => select()}>
                <Plus size={18} /> Nueva ficha
              </button>
              <input
                aria-label="Buscar fichas para editar"
                placeholder="Buscar fichas…"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              />
              <div className="ed-list-items">
                {filtered.map((item) => (
                  <button
                    key={item.slug}
                    aria-pressed={current === item.slug}
                    onClick={() => select(item)}
                  >
                    <span>
                      <strong>{item.name}</strong>
                      <small>
                        {item.category} · {item.skus.join(', ')}
                      </small>
                    </span>
                    {item.featured && <Star size={16} />}
                  </button>
                ))}
              </div>
            </aside>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void save(!e.remote.available);
              }}
              className="ed-form"
            >
              <h3>{current ? 'Editar ficha' : 'Nueva ficha'}</h3>
              {!current && (
                <label>
                  Usar una ficha como plantilla
                  <select
                    defaultValue=""
                    onChange={(event) => {
                      const template = e.items.find(
                        (item) => item.slug === event.target.value,
                      );
                      if (!template) return;
                      setDraft({
                        ...blank(),
                        category: template.category,
                        group: template.group,
                        text: template.text,
                        guide: template.guide,
                        specs: template.specs || [],
                        collection: template.collection,
                      });
                      setSpecText(template.specs?.join('\n') || '');
                    }}
                  >
                    <option value="">Ficha en blanco</option>
                    {e.items.map((item) => (
                      <option key={item.slug} value={item.slug}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Nombre de presentación
                <input
                  required
                  value={draft.name}
                  onChange={(event) => edit('name', event.target.value)}
                />
              </label>
              <div className="ed-fields">
                <label>
                  Categoría
                  <input
                    required
                    value={draft.category}
                    onChange={(event) => edit('category', event.target.value)}
                  />
                </label>
                <label>
                  Grupo
                  <input
                    required
                    value={draft.group}
                    onChange={(event) => edit('group', event.target.value)}
                  />
                </label>
                <label>
                  Colección
                  <input
                    value={draft.collection || ''}
                    onChange={(event) => edit('collection', event.target.value)}
                    list="ed-collections"
                  />
                  <datalist id="ed-collections">
                    {[
                      ...new Set(
                        e.items.map((item) => item.collection).filter(Boolean),
                      ),
                    ].map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </datalist>
                </label>
                <label className="ed-check">
                  <input
                    type="checkbox"
                    checked={!!draft.featured}
                    onChange={(event) => edit('featured', event.target.checked)}
                  />{' '}
                  Destacar ficha
                </label>
              </div>
              <fieldset>
                <legend>Variantes del catálogo central</legend>
                <div className="ed-selected">
                  {draft.skus.map((sku) => (
                    <button
                      type="button"
                      key={sku}
                      onClick={() =>
                        edit(
                          'skus',
                          draft.skus.filter((value) => value !== sku),
                        )
                      }
                    >
                      {sku} <X size={14} />
                    </button>
                  ))}
                </div>
                <input
                  placeholder="Buscar por SKU o nombre…"
                  aria-label="Buscar SKU del catálogo"
                  value={needle}
                  onChange={(event) => setNeedle(event.target.value)}
                />
                <div className="ed-skus">
                  {matchingSkus.map((p) => (
                    <button
                      type="button"
                      key={p.sku}
                      onClick={() => edit('skus', [...draft.skus, p.sku])}
                    >
                      <b>{p.sku}</b> {p.name} <Plus size={14} />
                    </button>
                  ))}
                </div>
              </fieldset>
              <label>
                Descripción comercial
                <textarea
                  rows={3}
                  value={draft.text}
                  onChange={(event) => edit('text', event.target.value)}
                />
              </label>
              <label>
                Guía de preparación
                <textarea
                  rows={3}
                  value={draft.guide}
                  onChange={(event) => edit('guide', event.target.value)}
                />
              </label>
              <label>
                Características técnicas (una por línea)
                <textarea
                  rows={3}
                  value={specText}
                  onChange={(event) => setSpecText(event.target.value)}
                />
              </label>
              <fieldset>
                <legend>Fotografías</legend>
                <div className="ed-media">
                  {draft.media?.map((url) => (
                    <figure key={url}>
                      <img src={url} alt="Vista previa de la ficha" />
                      <button
                        type="button"
                        aria-label="Quitar fotografía"
                        onClick={() =>
                          edit(
                            'media',
                            draft.media?.filter((value) => value !== url),
                          )
                        }
                      >
                        <X size={16} />
                      </button>
                    </figure>
                  ))}
                </div>
                <div className="ed-inline">
                  <input
                    value={mediaInput}
                    onChange={(event) => setMediaInput(event.target.value)}
                    placeholder="https://..."
                    aria-label="Enlace de fotografía"
                  />
                  <button
                    type="button"
                    onClick={() => addMedia('media', mediaInput)}
                  >
                    Añadir
                  </button>
                </div>
                <label className="ed-file">
                  <ImagePlus size={16} /> Subir fotografía{' '}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    disabled={uploading}
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (!file) return;
                      setUploading(true);
                      try {
                        const src = await imageData(file);
                        setDraft((prev) => ({
                          ...prev,
                          media: [...(prev.media || []), src],
                        }));
                      } catch (error) {
                        status(message(error), true);
                      } finally {
                        setUploading(false);
                      }
                    }}
                  />
                </label>
              </fieldset>
              <fieldset>
                <legend>Vídeos</legend>
                {draft.videos?.map((url) => (
                  <div className="ed-inline" key={url}>
                    <span>{url}</span>
                    <button
                      type="button"
                      aria-label="Quitar vídeo"
                      onClick={() =>
                        edit(
                          'videos',
                          draft.videos?.filter((value) => value !== url),
                        )
                      }
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
                <div className="ed-inline">
                  <input
                    aria-label="Enlace de vídeo"
                    placeholder="HTTPS del MP4, WebM o vídeo externo"
                    value={videoInput}
                    onChange={(event) => setVideoInput(event.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => addMedia('videos', videoInput)}
                  >
                    Añadir
                  </button>
                </div>
              </fieldset>
              <div className="ed-toolbar">
                <button
                  className="ed-primary"
                  disabled={busy || e.remote.loading || !draft.skus.length}
                  type="submit"
                >
                  {e.remote.saving
                    ? 'Guardando…'
                    : e.remote.available
                      ? 'Guardar ficha'
                      : 'Guardar solo en este navegador'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      download(buildPayload());
                    } catch (error) {
                      status(message(error), true);
                    }
                  }}
                >
                  Exportar borrador
                </button>
              </div>
              {current && (
                <fieldset className="ed-private">
                  <legend>Información interna · administradores</legend>
                  <small>
                    Guardado independiente con acceso restringido. Queda fuera
                    de la presentación y de las exportaciones.
                  </small>
                  <textarea
                    rows={4}
                    aria-label="Notas privadas"
                    value={privateNote}
                    onChange={(event) => setPrivateNote(event.target.value)}
                    disabled={!e.internal.available}
                  />
                  <button
                    type="button"
                    disabled={busy || !e.internal.available}
                    onClick={async () => {
                      try {
                        await e.saveNote(current, privateNote);
                        status('Notas internas sincronizadas.');
                      } catch (error) {
                        status(message(error), true);
                      }
                    }}
                  >
                    Guardar notas internas
                  </button>
                  {!e.internal.available && (
                    <small>
                      Notas internas no disponibles.{' '}
                      <button type="button" onClick={e.internal.reload}>
                        Reintentar acceso
                      </button>
                    </small>
                  )}
                </fieldset>
              )}
            </form>
          </div>
        )}
      </div>
    </dialog>
  );
}
export function EditorialAdmin() {
  const e = useEditorial();
  const [open, setOpen] = useState(false);
  if (!e.canEdit) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        <Settings2 size={18} /> Administrar fichas
      </button>
      {open && <EditorPanel close={() => setOpen(false)} />}
    </>
  );
}

export function EditorialDetail({
  good,
  presenting,
}: {
  good: Good;
  presenting: boolean;
}) {
  const e = useEditorial();
  const g: EditorialGood = good;
  const note = !presenting && e.canEdit ? e.notes[g.slug] : '';
  if (!g.specs?.length && !g.videos?.length && !note) return null;
  return (
    <section className="ed-detail">
      {!!g.specs?.length && (
        <div>
          <h3>Ficha técnica</h3>
          <ul>
            {g.specs.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      {!!g.videos?.length && (
        <div>
          <h3>Vídeos</h3>
          <div className="ed-videos">
            {g.videos.map((url, index) =>
              /\.(mp4|webm|ogg)([?#]|$)/i.test(url) ? (
                <video key={url} src={url} controls preload="metadata" />
              ) : (
                <a key={url} href={url} target="_blank" rel="noreferrer">
                  Ver vídeo {index + 1}
                </a>
              ),
            )}
          </div>
        </div>
      )}
      {note && (
        <details className="ed-private">
          <summary>Información interna · administradores</summary>
          <p>{note}</p>
        </details>
      )}
    </section>
  );
}
