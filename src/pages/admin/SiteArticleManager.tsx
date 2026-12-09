import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BookOpen,
  BriefcaseBusiness,
  Check,
  Clock,
  Code2,
  Columns,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FilePlus2,
  FileText,
  Image,
  Newspaper,
  Pencil,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { AppFrame, PageHeading } from '../../app/layout';
import { useAuth } from '../../auth/AuthProvider';
import { supabase } from '../../lib/supabaseClient';
import { usePersistentDraft } from '../../lib/usePersistentDraft';
import { DraftRecoveryBanner, PublishConfirmBar } from '../../components/ui/PublishConfirmBar';
import { Dialog, useConfirm } from '../../components/ui/OperationalKit';
import { SiteAdminNav } from './SiteAdminNav';
import { MarkdownBlockEditor } from './MarkdownBlockEditor';
import { ArticlePreview } from '../../public-site/ArticleMarkdown';

type ContentKind = 'blog' | 'publicaciones' | 'portafolio';
const ARTICLE_PAGE_SIZES = [10, 25, 50] as const;

type SiteArticle = {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  body_markdown: string;
  cover_image: string | null;
  tags: string[];
  is_published: boolean;
  published_at: string | null;
  updated_at: string;
  created_by: string | null;
};

type EditorState = {
  id?: string;
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  image: string;
  kind: ContentKind;
  published: boolean;
  publishedAt: string | null;
};

const blankEditor: EditorState = {
  title: '',
  slug: '',
  excerpt: '',
  body: '',
  image: '',
  kind: 'blog',
  published: false,
  publishedAt: null,
};

type ContentTemplate = {
  name: string;
  title: string;
  excerpt: string;
  body: string;
};

const TEMPLATES_BY_KIND: Record<ContentKind, ContentTemplate[]> = {
  blog: [
    {
      name: 'Guía paso a paso',
      title: 'Guía técnica: Cómo preparar tus archivos para rotulación e impresión de gran formato',
      excerpt: 'Aprende los estándares de color CMYK, resolución adecuada y sangrados necesarios para asegurar acabados nítidos y sin errores.',
      body: `## Introducción técnica

Preparar adecuadamente los artes finales ahorra costos de reimpresión y garantiza la máxima fidelidad cromática en nuestros plotters y mesas de acabado.

## 1. Espacio de color y resolución óptima

Para impresión publicitaria y señalética en gran formato:
- Trabaja siempre en modo de color **CMYK** (evita RGB para imprenta física).
- Para lonas y vallas exteriores (>3 metros), una resolución de **120 a 150 DPI a tamaño real** es suficiente.
- Para gigantografías vistas a corta distancia o rotulación vehicular, prepara a **200 a 300 DPI**.

## 2. Textos en curvas y sangrados perimetrales

Antes de exportar el archivo definitivo:
- Convierte todas las tipografías a contornos/curvas (\`Ctrl + Shift + O\` en Illustrator).
- Añade un mínimo de **3 a 5 mm de sangrado** perimetral para evitar bordes blancos en corte.

> Consejo Visual Corp: Deja un margen de seguridad interior de 3 cm respecto a costuras, ojales metálicos o bastidores de aluminio.

## 3. Formatos recomendados de entrega

- **PDF/X-1a** o PDF editable de alta resolución.
- **TIFF** con compresión LZW y canales acoplados.
- Archivos vectoriales originales (\`.AI\`, \`.EPS\`).`,
    },
    {
      name: 'Tendencias de branding / impresión',
      title: 'Tendencias de branding espacial e impresión comercial para este año',
      excerpt: 'Descubre los materiales sostenibles, iluminación LED arquitectónica y acabados hápticos que transforman puntos de venta.',
      body: `## La evolución del branding en espacios comerciales

El branding moderno supera el letrero tradicional: ahora busca crear atmósferas inmersivas donde cada cliente experimente la identidad de marca en tres dimensiones.

## Materiales de vanguardia y acabados táctiles

En Visual Corp implementamos combinaciones de alta durabilidad y elegancia:
- **Paneles de aluminio compuesto (ACM)** en acabados mate, cepillado y texturas amaderadas.
- **Acrílicos cristal y opal** cortados con láser CNC de precisión milimétrica.
- **Iluminación retroiluminada indirecta (Halo-lit)** con módulos LED de bajo consumo y temperatura cálida.

> La coherencia visual en fachadas e interiores incrementa el valor percibido del negocio hasta en un 40% desde la primera visita.

## Claves para renovar tu negocio

1. Unifica el lenguaje tipográfico en todos los ambientes.
2. Integra señalética direccional clara y accesible.
3. Asegura iluminación uniforme tanto de día como de noche.`,
    },
    {
      name: 'Consejos para empresas',
      title: '5 claves para maximizar el impacto visual de la fachada de tu negocio',
      excerpt: 'Estrategias de comunicación exterior, visibilidad vehicular y rotulación duradera para atraer nuevos clientes cada día.',
      body: `## Tu fachada comercial vende las 24 horas

Una fachada bien diseñada y rotulada con materiales profesionales es tu vendedor más constante y rentable.

## 1. Regla de los 3 segundos

Un peatón o conductor que circula frente a tu establecimiento solo dispone de 3 a 5 segundos para identificar quién eres y qué ofreces. La claridad y el contraste son fundamentales.

## 2. Contraste cromático y legibilidad

Evita combinaciones con bajo contraste (como gris sobre blanco o rojo sobre negro sin reborde). Utiliza tipografías geométricas o sans-serif legibles a distancia.

## 3. Rotulación vehicular como activo móvil

Si tu empresa cuenta con vehículos de distribución o visitas, rotularlos con vinil fundido de calidad industrial multiplica tus impactos publicitarios sin costo de alquiler mensual.

> En Visual Corp realizamos levantamiento técnico de medidas en sitio y simulaciones digitales antes de iniciar la producción.`,
    },
  ],
  publicaciones: [
    {
      name: 'Comunicado institucional',
      title: 'Comunicado oficial: Nuevos horarios de atención y recepción técnica de talleres',
      excerpt: 'Información institucional para nuestros clientes, agencias aliadas y proveedores sobre procesos de producción y entregas.',
      body: `## Estimados clientes y comunidad empresarial

Con el propósito de optimizar nuestros flujos de producción, manufactura y montajes en sitio, compartimos las actualizaciones operativas vigentes en Visual Corp.

## Horarios y canales de atención técnica

- **Recepción técnica y diseño:** Lunes a viernes de 08:30 a 18:00 en nuestra sede central de Milagro.
- **Taller de manufactura y rotulación:** Turnos continuos de corte, soldadura y termosellado.
- **Canal digital directo:** WhatsApp corporativo y plataforma Suite habilitados para seguimiento en tiempo real.

> Agradecemos su confianza continua en nuestros servicios de publicidad integral y producción gráfica.`,
    },
    {
      name: 'Lanzamiento / Promoción',
      title: 'Nueva temporada de soluciones visuales y acabados especiales',
      excerpt: 'Presentamos nuevos procesos de rotulación UV, letras corpóreas y señalética arquitectónica para el sector comercial e industrial.',
      body: `## Innovación y capacidad productiva en Visual Corp

Nos complace anunciar la incorporación de nuevos equipos y materiales certificados para satisfacer las exigencias de empresas de mediano y gran porte.

## Nuevas capacidades a tu disposición

- **Impresión UV curable en rígidos:** Aplicación directa sobre madera, vidrio, metal y PVC sintético sin necesidad de adhesivos.
- **Letras 3D corpóreas:** Fabricación automatizada en aluminio con cantos doblados por CNC y frente acrílico traslúcido.
- **Garantía extendida en exteriores:** Protección UV de fábrica contra decoloración solar e intemperie en la costa ecuatoriana.

> Consulta con nuestros asesores comerciales para acceder a demostraciones de muestras físicas en nuestro showroom.`,
    },
    {
      name: 'Novedad de taller',
      title: 'Novedades de producción: Nuevas capacidades técnicas en taller',
      excerpt: 'Ampliamos nuestra bahía de rotulación para atender flotas comerciales completas con tiempos récord de entrega.',
      body: `## Detrás de escena: Trabajo en taller

Para responder a la creciente demanda de rotulación de flotas de distribución e industriales, hemos expandido nuestra nave de aplicación técnica.

## Beneficios para tu flota

- **Espacio techado climatizado:** Libre de polvo y humedad ambiental para garantizar máxima adherencia del adhesivo.
- **Equipo certificado en viniles fundidos (Cast):** Especialistas en termoformado sobre molduras, curvas y remaches difíciles.
- **Tiempos reducidos:** Retiro de vinil anterior, preparación química de superficie y entrega en plazos pactados.`,
    },
  ],
  portafolio: [
    {
      name: 'Caso documentado (completar con datos verificados)',
      title: '',
      excerpt: '',
      body: `## El reto

Describe la necesidad del cliente con información confirmada. Omite nombres o datos que no estén autorizados para publicación.

## Objetivo del proyecto

¿Qué debía resolver el trabajo? Incluye solo el alcance acordado.

## La solución realizada

Describe las piezas, materiales y procesos que se puedan respaldar con el registro del proyecto.

## Resultado comprobable

Incluye resultados observables o medibles únicamente si están documentados. Si no hay medición, describe el entregable final sin atribuir impacto comercial.

## Ficha del proyecto

- **Cliente / sector:** [confirmar permiso y dato publicable]
- **Ubicación:** [confirmar]
- **Alcance y fechas:** [confirmar]
- **Crédito fotográfico:** [confirmar]
- **Permiso para publicar imágenes y marca:** [confirmar antes de publicar]`,
    },
  ],
};

function kindFromTags(tags: string[] = []): ContentKind {
  const normalized = tags.map((tag) => tag.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
  if (normalized.includes('portafolio') || normalized.includes('portfolio')) return 'portafolio';
  if (normalized.includes('publicacion') || normalized.includes('publicaciones')) return 'publicaciones';
  return 'blog';
}

function slugify(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function formatKind(kind: ContentKind) {
  return kind === 'portafolio' ? 'Portafolio' : kind === 'publicaciones' ? 'Publicación' : 'Blog';
}

function formatDate(dateStr: string) {
  try {
    return new Date(dateStr).toLocaleDateString('es-EC', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return dateStr;
  }
}

function ArticleListThumbnail({ src, title }: { src: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="article-list-thumb fallback" aria-hidden="true">
        <Image size={16} />
      </div>
    );
  }
  return (
    <div className="article-list-thumb">
      <img src={src} alt={`Portada de ${title}`} loading="lazy" onError={() => setFailed(true)} />
    </div>
  );
}

function articleToEditorState(article: SiteArticle): EditorState {
  return {
    id: article.id,
    title: article.title,
    slug: article.slug,
    excerpt: article.excerpt,
    body: article.body_markdown,
    image: article.cover_image || '',
    kind: kindFromTags(article.tags),
    published: article.is_published,
    publishedAt: article.published_at,
  };
}

export function SiteArticleManager({ initialKind }: { initialKind?: ContentKind } = {}) {
  const { organizationId, user, hasPermission } = useAuth();
  const confirm = useConfirm();
  const canPublish = hasPermission('website', 'publish_content');
  const [articles, setArticles] = useState<SiteArticle[]>([]);
  const [activeArticleId, setActiveArticleId] = useState<string | undefined>(undefined);
  const [term, setTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<(typeof ARTICLE_PAGE_SIZES)[number]>(10);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [bodyMode, setBodyMode] = useState<'blocks' | 'markdown'>('blocks');
  const [viewLayout, setViewLayout] = useState<'edit' | 'split' | 'preview'>('edit');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);

  const serverEditor = useMemo<EditorState>(() => {
    if (activeArticleId) {
      const found = articles.find((article) => article.id === activeArticleId);
      if (found) return articleToEditorState(found);
    }
    return { ...blankEditor, kind: initialKind || 'blog' };
  }, [activeArticleId, articles, initialKind]);

  const {
    draft: editor,
    setDraft: setEditor,
    isDirty,
    draftSavedAt,
    isRecovered,
    pendingRecovery,
    recoverDraft,
    dismissRecovery,
    discardDraft,
    markSaved,
  } = usePersistentDraft<EditorState>({
    orgId: organizationId,
    draftKey: `article:${initialKind || 'contenido'}`,
    serverValue: serverEditor,
  });

  const handleRecoverArticleDraft = () => {
    if (pendingRecovery?.value.id) {
      setActiveArticleId(pendingRecovery.value.id);
    } else {
      setActiveArticleId(undefined);
    }
    recoverDraft();
    setBodyMode('blocks');
  };

  const refresh = useCallback(async () => {
    if (!supabase || !organizationId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error: queryError } = await supabase
      .from('site_articles')
      .select('*')
      .eq('organization_id', organizationId)
      .order('updated_at', { ascending: false });
    if (queryError) setError(queryError.message);
    else setArticles((data || []) as SiteArticle[]);
    setLoading(false);
  }, [organizationId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    setCoverFailed(false);
  }, [editor.image]);

  // Section-scoped articles
  const sectionArticles = useMemo(() => {
    return articles.filter((article) => !initialKind || kindFromTags(article.tags) === initialKind);
  }, [articles, initialKind]);

  // Executive KPI stats scoped to this section
  const kpiStats = useMemo(() => {
    const total = sectionArticles.length;
    const published = sectionArticles.filter((a) => a.is_published).length;
    const drafts = sectionArticles.filter((a) => !a.is_published).length;
    const withCover = sectionArticles.filter((a) => Boolean(a.cover_image && a.cover_image.trim())).length;
    return { total, published, drafts, withCover };
  }, [sectionArticles]);

  // Filtered list with status pills and search query
  const filtered = useMemo(() => {
    return sectionArticles.filter((article) => {
      if (statusFilter === 'published' && !article.is_published) return false;
      if (statusFilter === 'draft' && article.is_published) return false;
      const termLower = term.trim().toLocaleLowerCase('es');
      if (!termLower) return true;
      return `${article.title} ${article.excerpt} ${article.slug}`.toLocaleLowerCase('es').includes(termLower);
    });
  }, [sectionArticles, statusFilter, term]);

  useEffect(() => {
    setPage(1);
  }, [initialKind, statusFilter, term, pageSize]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageStart = filtered.length ? (safePage - 1) * pageSize : 0;
  const pageEnd = Math.min(pageStart + pageSize, filtered.length);
  const visibleArticles = useMemo(
    () => filtered.slice(pageStart, pageEnd),
    [filtered, pageEnd, pageStart]
  );

  useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [page, safePage]);

  const confirmDiscardIfDirty = async (actionTitle: string, actionDescription: string) => {
    if (!isDirty && !isRecovered) return true;
    return confirm({
      eyebrow: 'BORRADOR SIN GUARDAR',
      title: actionTitle,
      description: actionDescription,
      tone: 'warning',
      confirmLabel: 'Sí, continuar',
      cancelLabel: 'Seguir editando',
    });
  };

  const editArticle = async (article: SiteArticle) => {
    if (article.created_by && article.created_by !== user?.id) {
      setError('Por seguridad, solo puedes modificar entradas creadas por tu cuenta.');
      return;
    }
    if (editor.id !== article.id) {
      const ok = await confirmDiscardIfDirty(
        `¿Reemplazar el editor con "${article.title}"?`,
        'Tienes cambios sin guardar en el formulario actual. Si continúas, se cargará el artículo seleccionado.'
      );
      if (!ok) return;
    }
    setActiveArticleId(article.id);
    markSaved(articleToEditorState(article));
    setBodyMode('blocks');
    setError('');
    setNotice('');
  };

  const reset = async (skipConfirm = false) => {
    if (!skipConfirm && (isDirty || isRecovered)) {
      const ok = await confirm({
        eyebrow: 'LIMPIAR EDITOR',
        title: '¿Descartar el borrador actual y empezar una nueva entrada?',
        description: 'Se eliminarán los cambios locales no guardados en esta sección.',
        tone: 'danger',
        destructive: true,
        confirmLabel: 'Sí, limpiar',
        cancelLabel: 'Volver al editor',
      });
      if (!ok) return;
    }
    const cleanBlank: EditorState = { ...blankEditor, kind: initialKind || 'blog' };
    setActiveArticleId(undefined);
    markSaved(cleanBlank);
    setBodyMode('blocks');
    setError('');
    setNotice('');
  };

  const duplicateArticle = async (article: SiteArticle) => {
    const ok = await confirmDiscardIfDirty(
      `¿Duplicar "${article.title}" en el editor?`,
      'Tienes cambios locales pendientes que serán reemplazados por la copia.'
    );
    if (!ok) return;
    setActiveArticleId(undefined);
    setEditor({
      title: `${article.title} (Copia)`,
      slug: slugify(`${article.slug}-copia`),
      excerpt: article.excerpt,
      body: article.body_markdown,
      image: article.cover_image || '',
      kind: kindFromTags(article.tags),
      published: false,
      publishedAt: null,
    });
    setBodyMode('blocks');
    setError('');
    setNotice(`Borrador duplicado de "${article.title}". Modifica el contenido y guarda.`);
  };

  const togglePublishArticle = async (article: SiteArticle) => {
    if (!supabase || !organizationId || !canPublish) return;
    const canEdit = !article.created_by || article.created_by === user?.id;
    if (!canEdit) {
      setError('Por seguridad, solo puedes modificar entradas creadas por tu cuenta.');
      return;
    }
    const nextPublished = !article.is_published;
    const kindPath =
      kindFromTags(article.tags) === 'portafolio'
        ? '/portafolio'
        : kindFromTags(article.tags) === 'publicaciones'
        ? '/publicaciones'
        : '/blog';
    const accepted = await confirm({
      eyebrow: nextPublished ? 'PUBLICAR EN VIVO' : 'OCULTAR DE LA WEB',
      title: nextPublished
        ? `¿Publicar "${article.title}" en ${kindPath}?`
        : `¿Ocultar "${article.title}" y pasarla a borrador?`,
      description: nextPublished
        ? `La entrada quedará visible para cualquier visitante en ${kindPath}/${article.slug}.`
        : `La entrada dejará de mostrarse en ${kindPath} y pasará a borrador interno.`,
      tone: nextPublished ? 'brand' : 'warning',
      confirmLabel: nextPublished ? 'Sí, publicar' : 'Sí, pasar a borrador',
      cancelLabel: 'Cancelar',
    });
    if (!accepted) return;

    const nextPublishedAt = nextPublished ? (article.published_at || new Date().toISOString()) : null;
    try {
      const { error: updateError } = await supabase
        .from('site_articles')
        .update({
          is_published: nextPublished,
          published_at: nextPublishedAt,
          updated_at: new Date().toISOString(),
        })
        .eq('id', article.id)
        .eq('organization_id', organizationId);
      if (updateError) throw updateError;
      if (activeArticleId === article.id && !isDirty) {
        setEditor((current) => ({
          ...current,
          published: nextPublished,
          publishedAt: nextPublishedAt,
        }));
      }
      setNotice(nextPublished ? `"${article.title}" publicada en la web.` : `"${article.title}" pasada a borrador.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo cambiar el estado de publicación.');
    }
  };

  const deleteArticle = async (article: SiteArticle) => {
    if (!supabase || !organizationId) return;
    const accepted = await confirm({
      eyebrow: 'ELIMINAR ENTRADA',
      title: `¿Eliminar permanentemente "${article.title}"?`,
      description: 'Esta acción elimina el artículo de la base compartida y lo retira del sitio web si estaba publicado.',
      tone: 'danger',
      destructive: true,
      confirmLabel: 'Sí, eliminar',
      cancelLabel: 'Cancelar',
    });
    if (!accepted) return;
    try {
      const { error: deleteError } = await supabase
        .from('site_articles')
        .delete()
        .eq('id', article.id)
        .eq('organization_id', organizationId);
      if (deleteError) throw deleteError;
      setNotice('Entrada eliminada de la base compartida.');
      if (editor.id === article.id) {
        await reset(true);
      }
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo eliminar la entrada.');
    }
  };

  const executeSave = async () => {
    if (!supabase || !organizationId || !editor.title.trim() || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    const tags = [editor.kind];
    const shouldPublish = Boolean(editor.published && canPublish);
    const publishedAt = shouldPublish ? (editor.publishedAt || new Date().toISOString()) : null;
    const values = {
      organization_id: organizationId,
      title: editor.title.trim(),
      slug: slugify(editor.slug || editor.title),
      excerpt: editor.excerpt.trim(),
      body_markdown: editor.body.trim(),
      cover_image: editor.image.trim() || null,
      tags,
      is_published: shouldPublish,
      published_at: publishedAt,
      updated_at: new Date().toISOString(),
    };
    try {
      const result = editor.id
        ? await supabase.from('site_articles').update(values).eq('id', editor.id).eq('organization_id', organizationId)
        : await supabase.from('site_articles').insert({ ...values, created_by: user?.id || null });
      if (result.error) throw result.error;
      setNotice(shouldPublish ? 'Contenido publicado y listo para la página web.' : 'Borrador guardado sin mostrarlo en la página.');
      const cleanBlank: EditorState = { ...blankEditor, kind: initialKind || 'blog' };
      setActiveArticleId(undefined);
      markSaved(cleanBlank);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar el contenido.');
    } finally {
      setSaving(false);
    }
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !organizationId || !editor.title.trim() || saving) return;
    const willPublish = Boolean(editor.published && canPublish);
    const base = editor.kind === 'portafolio' ? '/portafolio' : editor.kind === 'publicaciones' ? '/publicaciones' : '/blog';
    const previewSlug = `${base}/${editor.slug || slugify(editor.title) || 'url-del-articulo'}`;
    const accepted = await confirm({
      eyebrow: willPublish ? 'CONFIRMAR PUBLICACIÓN EN VIVO' : 'GUARDAR BORRADOR INTERNO',
      title: willPublish
        ? `¿Publicar "${editor.title.trim()}" en ${base}?`
        : `¿Guardar "${editor.title.trim()}" como borrador interno?`,
      description: willPublish
        ? `La entrada quedará visible para el público en ${previewSlug}.`
        : 'La entrada se guardará en la base compartida como borrador privado (no visible en la web).',
      summaryItems: [
        { label: 'Sección', value: formatKind(editor.kind) },
        { label: 'Ruta web', value: previewSlug },
        { label: 'Estado', value: willPublish ? 'Visible en la página web' : 'Borrador interno' },
      ],
      tone: willPublish ? 'brand' : 'info',
      confirmLabel: willPublish ? 'Publicar en vivo' : 'Guardar borrador',
      cancelLabel: 'Revisar antes',
    });
    if (accepted) {
      await executeSave();
    }
  };

  // SEO & Readability calculations
  const wordsCount = useMemo(() => {
    const raw = editor.body.trim();
    return raw ? raw.split(/\s+/).filter(Boolean).length : 0;
  }, [editor.body]);

  const readingTime = useMemo(() => {
    return Math.max(1, Math.ceil(wordsCount / 200));
  }, [wordsCount]);

  const basePath = editor.kind === 'portafolio' ? '/portafolio' : editor.kind === 'publicaciones' ? '/publicaciones' : '/blog';
  const targetSlug = editor.slug || slugify(editor.title) || 'url-del-articulo';
  const slugPreview = `${basePath}/${targetSlug}`;

  const handleCopyUrl = async () => {
    try {
      const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${slugPreview}` : slugPreview;
      await navigator.clipboard.writeText(fullUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      // Fallback
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2200);
    }
  };

  const title = initialKind === 'portafolio' ? 'Portafolio' : initialKind === 'publicaciones' ? 'Publicaciones' : initialKind === 'blog' ? 'Blog' : 'Contenido del sitio';
  const activeTab = initialKind === 'portafolio' ? '/admin/portafolio' : initialKind === 'publicaciones' ? '/admin/publicaciones' : initialKind === 'blog' ? '/admin/blog' : '/admin/contenido';

  return (
    <AppFrame area="admin">
      <PageHeading
        eyebrow="EDITOR DEL SITIO"
        title={title}
        description="Crea borradores, ordénalos con bloques visuales y publica cada entrada en su sección correspondiente."
        action={
          <button className="button button-dark" type="button" onClick={() => void reset()}>
            <FilePlus2 size={16} /> Nuevo contenido
          </button>
        }
      />
      <SiteAdminNav active={activeTab} />

      <DraftRecoveryBanner
        pendingRecovery={pendingRecovery}
        itemLabel={title.toLowerCase()}
        onRecover={handleRecoverArticleDraft}
        onDismiss={dismissRecovery}
      />

      <PublishConfirmBar
        isDirty={isDirty}
        isRecovered={isRecovered}
        draftSavedAt={draftSavedAt}
        sectionName={`${title} · ${editor.title.trim() || 'Nueva entrada'}`}
        canPublish={Boolean(editor.title.trim()) && (!editor.published || canPublish)}
        publishing={saving}
        previewLabel="Vista previa completa"
        publishLabel={editor.published && canPublish ? 'Publicar en vivo' : 'Guardar borrador'}
        publishConfirmTitle={
          editor.published && canPublish
            ? `¿Publicar "${editor.title.trim() || 'esta entrada'}" en ${basePath}?`
            : `¿Guardar "${editor.title.trim() || 'esta entrada'}" como borrador?`
        }
        publishConfirmDescription={
          editor.published && canPublish
            ? `La entrada quedará publicada de inmediato en ${slugPreview}.`
            : 'Se guardará en la base compartida sin mostrarse todavía en la página pública.'
        }
        publishSummaryItems={[
          { label: 'Sección', value: formatKind(editor.kind) },
          { label: 'Ruta web', value: slugPreview },
          { label: 'Estado', value: editor.published && canPublish ? 'Visible en la web' : 'Borrador interno' },
        ]}
        onPreview={() => setPreviewOpen(true)}
        onDiscard={discardDraft}
        onPublish={executeSave}
      />

      {/* Executive KPI Strip */}
      <section className="site-admin-kpi-grid" aria-label="Métricas de contenido en esta sección">
        <div className="site-admin-kpi-card">
          <div className="kpi-icon total">
            <FileText size={18} />
          </div>
          <div className="kpi-info">
            <span className="kpi-label">Entradas en sección</span>
            <b className="kpi-value">{kpiStats.total}</b>
            <small className="kpi-hint">{initialKind ? formatKind(initialKind) : 'Sección activa'}</small>
          </div>
        </div>

        <div className="site-admin-kpi-card">
          <div className="kpi-icon is-published">
            <Eye size={18} />
          </div>
          <div className="kpi-info">
            <span className="kpi-label">Publicadas</span>
            <b className="kpi-value">{kpiStats.published}</b>
            <small className="kpi-hint">Visibles en la web</small>
          </div>
        </div>

        <div className="site-admin-kpi-card">
          <div className="kpi-icon is-draft">
            <EyeOff size={18} />
          </div>
          <div className="kpi-info">
            <span className="kpi-label">Borradores</span>
            <b className="kpi-value">{kpiStats.drafts}</b>
            <small className="kpi-hint">En redacción interna</small>
          </div>
        </div>

        <div className="site-admin-kpi-card">
          <div className="kpi-icon is-cover">
            <Image size={18} />
          </div>
          <div className="kpi-info">
            <span className="kpi-label">Con portada</span>
            <b className="kpi-value">{kpiStats.withCover}</b>
            <small className="kpi-hint">Con imagen visual</small>
          </div>
        </div>
      </section>

      <div className="site-content-admin-grid">
        <form className="panel form-panel site-content-editor" onSubmit={save}>
          <div className="panel-heading">
            <div>
              <span className="eyebrow">{editor.id ? 'EDITAR CONTENIDO' : 'NUEVO CONTENIDO'}</span>
              <h2>{editor.id ? editor.title || 'Sin título' : 'Crea una entrada'}</h2>
            </div>
            {editor.kind === 'portafolio' ? (
              <BriefcaseBusiness size={19} />
            ) : editor.kind === 'publicaciones' ? (
              <Newspaper size={19} />
            ) : (
              <BookOpen size={19} />
            )}
          </div>

          {notice && (
            <div className="site-content-notice" role="status">
              <Check size={15} />
              {notice}
            </div>
          )}

          {error && (
            <div className="op-flow-alert error" role="alert">
              {error}
            </div>
          )}

          {initialKind ? (
            <div className="site-content-kind-lock">
              <span>Sección</span>
              <b>{formatKind(initialKind)}</b>
              <small>El contenido nuevo se guardará en esta sección.</small>
            </div>
          ) : (
            <label>
              Tipo de contenido
              <select
                value={editor.kind}
                onChange={(event) => setEditor((current) => ({ ...current, kind: event.target.value as ContentKind }))}
              >
                <option value="blog">Artículo de blog</option>
                <option value="publicaciones">Publicación</option>
                <option value="portafolio">Proyecto de portafolio</option>
              </select>
            </label>
          )}

          {/* Quick Content Starters / Templates */}
          {(!editor.body.trim() || !editor.id) && (
            <div className="site-content-templates">
              <div className="templates-header">
                <Sparkles size={14} className="templates-sparkle-icon" />
                <span>Plantillas rápidas para {formatKind(editor.kind)}:</span>
              </div>
              <div className="templates-pills">
                {TEMPLATES_BY_KIND[editor.kind]?.map((tpl) => (
                  <button
                    key={tpl.name}
                    type="button"
                    className="template-pill-button"
                    onClick={async () => {
                      if (editor.body.trim()) {
                        const ok = await confirm({
                          eyebrow: 'APLICAR PLANTILLA',
                          title: `¿Reemplazar el cuerpo actual con la plantilla "${tpl.name}"?`,
                          description: 'El contenido del cuerpo actual será reemplazado en tu borrador local.',
                          tone: 'warning',
                          confirmLabel: 'Sí, cargar plantilla',
                          cancelLabel: 'Cancelar',
                        });
                        if (!ok) return;
                      }
                      setEditor((current) => ({
                        ...current,
                        title: current.title ? current.title : tpl.title,
                        slug: current.slug ? current.slug : slugify(tpl.title),
                        excerpt: current.excerpt ? current.excerpt : tpl.excerpt,
                        body: tpl.body,
                      }));
                      setNotice(`Plantilla "${tpl.name}" cargada en el editor.`);
                    }}
                  >
                    <FileText size={12} />
                    <span>{tpl.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <label>
            Título
            <input
              required
              value={editor.title}
              onChange={(event) =>
                setEditor((current) => ({
                  ...current,
                  title: event.target.value,
                  slug: current.id || current.slug ? current.slug : slugify(event.target.value),
                }))
              }
              placeholder="Título visible de la entrada"
            />
          </label>

          <label>
            URL del contenido (slug)
            <input
              value={editor.slug}
              onChange={(event) => setEditor((current) => ({ ...current, slug: slugify(event.target.value) }))}
              placeholder="se-genera-desde-el-titulo"
            />
          </label>

          <label>
            Descripción breve
            <textarea
              rows={3}
              value={editor.excerpt}
              onChange={(event) => setEditor((current) => ({ ...current, excerpt: event.target.value }))}
              placeholder="Resumen atractivo para tarjetas, listados y buscadores..."
            />
          </label>

          <label>
            Imagen de portada (URL)
            <input
              type="url"
              value={editor.image}
              onChange={(event) => setEditor((current) => ({ ...current, image: event.target.value }))}
              placeholder="https://..."
            />
          </label>

          {/* SEO & Readability Meter Bar */}
          <div className="site-content-seo-bar">
            <div className="seo-metric">
              <span className="seo-metric-label">Palabras:</span>
              <b className="seo-metric-value">{wordsCount}</b>
            </div>
            <div className="seo-metric">
              <Clock size={13} />
              <span>~{readingTime} min de lectura</span>
            </div>
            <div className="seo-metric seo-url-preview">
              <span className="seo-metric-label">Ruta web:</span>
              <code className="seo-slug-pill">{slugPreview}</code>
              <button
                type="button"
                className="button-copy-url"
                onClick={handleCopyUrl}
                title="Copiar ruta de URL al portapapeles"
              >
                {copiedUrl ? (
                  <>
                    <Check size={12} /> Copiada
                  </>
                ) : (
                  <>
                    <Copy size={12} /> Copiar URL
                  </>
                )}
              </button>
            </div>
            {editor.image.trim() && (
              <div className="seo-metric seo-cover-check">
                <span className="seo-metric-label">Portada:</span>
                {coverFailed ? (
                  <span className="cover-badge error">⚠️ Falló imagen</span>
                ) : (
                  <span className="cover-badge ok">
                    <img
                      src={editor.image.trim()}
                      alt="Miniatura de portada"
                      onError={() => setCoverFailed(true)}
                      className="seo-cover-thumb"
                    />
                    OK
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Body Heading with Format Switch & Layout View Mode Switch */}
          <div className="site-content-body-heading">
            <div className="site-content-heading-left">
              <label htmlFor="site-content-body">Contenido</label>
              <div className="site-content-mode-switch" role="group" aria-label="Modo de edición">
                <button
                  type="button"
                  className={bodyMode === 'blocks' ? 'is-active' : ''}
                  onClick={() => setBodyMode('blocks')}
                  title="Editor visual con bloques modulares"
                >
                  <Pencil size={13} /> Bloques
                </button>
                <button
                  type="button"
                  className={bodyMode === 'markdown' ? 'is-active' : ''}
                  onClick={() => setBodyMode('markdown')}
                  title="Editor de código Markdown"
                >
                  <Code2 size={13} /> Markdown
                </button>
              </div>
            </div>

            <div className="site-content-layout-switch" role="group" aria-label="Disposición de pantalla">
              <button
                type="button"
                className={viewLayout === 'edit' ? 'is-active' : ''}
                onClick={() => setViewLayout('edit')}
                title="Editor a ancho completo con espacio amplio"
              >
                <Edit3 size={13} /> Edición
              </button>
              <button
                type="button"
                className={viewLayout === 'split' ? 'is-active' : ''}
                onClick={() => setViewLayout('split')}
                title="Editor y vista previa en columnas divididas"
              >
                <Columns size={13} /> Dividido
              </button>
              <button
                type="button"
                className={viewLayout === 'preview' ? 'is-active' : ''}
                onClick={() => setViewLayout('preview')}
                title="Vista previa completa del artículo"
              >
                <Eye size={13} /> Vista previa
              </button>
            </div>
          </div>

          {/* Editor Workspace Studio Grid */}
          <div className={`site-content-studio-grid layout-${viewLayout}`}>
            {(viewLayout === 'edit' || viewLayout === 'split') && (
              <div className="site-content-editor-pane">
                {bodyMode === 'blocks' ? (
                  <MarkdownBlockEditor
                    key={editor.id || 'new'}
                    value={editor.body}
                    onChange={(body) => setEditor((current) => ({ ...current, body }))}
                  />
                ) : (
                  <textarea
                    id="site-content-body"
                    className="site-content-body-field"
                    rows={16}
                    value={editor.body}
                    onChange={(event) => setEditor((current) => ({ ...current, body: event.target.value }))}
                    placeholder="Escribe Markdown directo. Separa párrafos con una línea en blanco."
                  />
                )}
              </div>
            )}

            {(viewLayout === 'preview' || viewLayout === 'split') && (
              <section className="site-content-preview-panel">
                <div className="site-content-preview-heading">
                  <span>VISTA PREVIA PÚBLICA</span>
                  <small>Se actualiza mientras editas</small>
                </div>
                <ArticlePreview
                  title={editor.title}
                  excerpt={editor.excerpt}
                  cover={editor.image}
                  body={editor.body}
                  kind={editor.kind}
                />
              </section>
            )}
          </div>

          <label className="toggle-row site-content-publish">
            <span>
              <b>Visible en la página web</b>
              <small>
                {canPublish
                  ? 'Al publicar, aparecerá de inmediato en la sección elegida.'
                  : 'Tu perfil puede guardar borradores; hace falta permiso de publicación para mostrarlo.'}
              </small>
            </span>
            <input
              type="checkbox"
              disabled={!canPublish}
              checked={editor.published}
              onChange={(event) => setEditor((current) => ({ ...current, published: event.target.checked }))}
            />
          </label>

          <div className="site-content-actions">
            <button className="button button-dark" type="submit" disabled={saving || !editor.title.trim()}>
              <Save size={16} />
              {saving ? 'Guardando…' : editor.published && canPublish ? 'Publicar en vivo' : 'Guardar borrador'}
            </button>
            <button className="button button-light" type="button" onClick={() => void reset()}>
              Limpiar
            </button>
          </div>
        </form>

        {/* Existing Entries List */}
        <section className="panel site-content-list">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">CMS COMPARTIDO</span>
              <h2>Entradas existentes</h2>
            </div>
            <span className="muted-count">{filtered.length} en esta sección</span>
          </div>

          {/* Search Box with Inline Icon & Clear Button */}
          <div className="search-box">
            <Search size={16} aria-hidden="true" />
            <input
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder="Buscar título o URL en esta sección..."
            />
            {term && (
              <button
                type="button"
                className="search-clear-button"
                onClick={() => setTerm('')}
                aria-label="Limpiar búsqueda"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Status Filter Pills */}
          <div className="site-admin-filter-pills" role="tablist" aria-label="Filtrar por estado">
            <button
              type="button"
              className={`filter-pill ${statusFilter === 'all' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('all')}
            >
              Todos <span className="pill-count">{sectionArticles.length}</span>
            </button>
            <button
              type="button"
              className={`filter-pill ${statusFilter === 'published' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('published')}
            >
              Publicados <span className="pill-count">{kpiStats.published}</span>
            </button>
            <button
              type="button"
              className={`filter-pill ${statusFilter === 'draft' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('draft')}
            >
              Borradores <span className="pill-count">{kpiStats.drafts}</span>
            </button>
          </div>

          {loading ? (
            <div className="empty-state">Cargando contenido…</div>
          ) : filtered.length ? (
            <>
            <div className="site-content-list-items">
              {visibleArticles.map((article) => {
                const kind = kindFromTags(article.tags);
                const path = kind === 'portafolio' ? '/portafolio' : kind === 'publicaciones' ? '/publicaciones' : '/blog';
                const canEdit = !article.created_by || article.created_by === user?.id;
                const isSelected = editor.id === article.id;

                return (
                  <article
                    className={`site-content-list-item ${isSelected ? 'is-active-editor' : ''}`}
                    key={article.id}
                  >
                    <ArticleListThumbnail src={article.cover_image} title={article.title} />

                    <div className="site-content-list-copy">
                      <div className="article-title-row">
                        <b>{article.title}</b>
                        <span className={`site-content-status ${article.is_published ? 'published' : 'draft'}`}>
                          {article.is_published ? (
                            <>
                              <Eye size={12} /> Publicado
                            </>
                          ) : (
                            <>
                              <EyeOff size={12} /> Borrador
                            </>
                          )}
                        </span>
                      </div>

                      <div className="article-meta-row">
                        <span className={`site-content-type type-${kind}`}>
                          {kind === 'portafolio' ? (
                            <BriefcaseBusiness size={12} />
                          ) : kind === 'publicaciones' ? (
                            <Newspaper size={12} />
                          ) : (
                            <BookOpen size={12} />
                          )}
                          {formatKind(kind)}
                        </span>
                        <small className="article-slug-text">
                          {path}/{article.slug}
                        </small>
                        <span className="article-date-sep">·</span>
                        <small className="article-updated-date">Act: {formatDate(article.updated_at)}</small>
                      </div>
                    </div>

                    <div className="site-content-item-actions">
                      <button
                        type="button"
                        className="icon-button edit"
                        aria-label={canEdit ? `Editar ${article.title}` : `${article.title}, solo lectura`}
                        disabled={!canEdit}
                        onClick={() => void editArticle(article)}
                        title="Editar entrada en el formulario"
                      >
                        <Pencil size={15} />
                      </button>

                      {canPublish && canEdit && (
                        <button
                          type="button"
                          className={`icon-button toggle-pub ${article.is_published ? 'is-pub' : ''}`}
                          onClick={() => void togglePublishArticle(article)}
                          title={article.is_published ? 'Ocultar (pasar a borrador)' : 'Publicar en la web'}
                          aria-label={article.is_published ? 'Ocultar' : 'Publicar'}
                        >
                          {article.is_published ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      )}

                      <button
                        type="button"
                        className="icon-button duplicate"
                        onClick={() => void duplicateArticle(article)}
                        title="Duplicar como nuevo borrador"
                        aria-label="Duplicar como nuevo borrador"
                      >
                        <Copy size={15} />
                      </button>

                      {canEdit && (
                        <button
                          type="button"
                          className="icon-button delete"
                          onClick={() => void deleteArticle(article)}
                          title="Eliminar entrada"
                          aria-label="Eliminar entrada"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
            {filtered.length > 0 && (
              <nav className="site-content-pagination" aria-label="Paginación de entradas">
                <span aria-live="polite">Mostrando {pageStart + 1}–{pageEnd} de {filtered.length}</span>
                <div className="site-content-pagination-controls">
                  <label>
                    <span>Filas por página</span>
                    <select
                      value={pageSize}
                      onChange={(event) => setPageSize(Number(event.target.value) as (typeof ARTICLE_PAGE_SIZES)[number])}
                    >
                      {ARTICLE_PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
                    </select>
                  </label>
                  <span>Página {safePage} de {pageCount}</span>
                  <button type="button" disabled={safePage <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>
                    Anterior
                  </button>
                  <button type="button" disabled={safePage >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>
                    Siguiente
                  </button>
                </div>
              </nav>
            )}
            </>
          ) : (
            <div className="empty-state">
              <span>
                <BookOpen size={19} />
              </span>
              <b>No hay entradas que coincidan</b>
              <p>Prueba con otros términos de búsqueda o crea una nueva entrada desde el formulario.</p>
            </div>
          )}
        </section>
      </div>

      <Dialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        size="xl"
        tone="brand"
        eyebrow={`VISTA PREVIA EN VIVO · ${slugPreview.toUpperCase()}`}
        title={editor.title.trim() || 'Artículo sin título'}
        description={
          editor.published
            ? 'Así se mostrará esta entrada en el sitio público al confirmar.'
            : 'Previsualización interna (actualmente marcada como borrador).'
        }
        footer={
          <button type="button" className="button button-outline" onClick={() => setPreviewOpen(false)}>
            Cerrar vista previa
          </button>
        }
      >
        <section className="site-content-preview-panel" style={{ border: 0, boxShadow: 'none', padding: 0 }}>
          <ArticlePreview
            title={editor.title}
            excerpt={editor.excerpt}
            cover={editor.image}
            body={editor.body}
            kind={editor.kind}
          />
        </section>
      </Dialog>
    </AppFrame>
  );
}

export function BlogAdmin() {
  return <SiteArticleManager initialKind="blog" />;
}

export function PublicationsAdmin() {
  return <SiteArticleManager initialKind="publicaciones" />;
}

export function PortfolioAdmin() {
  return <SiteArticleManager initialKind="portafolio" />;
}
