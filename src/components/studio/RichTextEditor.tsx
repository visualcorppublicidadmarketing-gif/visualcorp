import React, { useEffect, useId, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Ban,
  Bold,
  Check,
  ChevronDown,
  Code2,
  Columns3,
  Eraser,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  LoaderCircle,
  Maximize2,
  Plus,
  Quote,
  Redo2,
  Rows3,
  Strikethrough,
  Table2,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  X,
} from 'lucide-react';
import { optimizeCommercialImage } from '../../lib/commercialAssets';
import { createRichTextExtensions } from './richTextExtensions';
import { sanitizeRichTextHtml } from './richTextHtml';
import './rich-text-editor.css';

export type RichTextEditorProps = {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  minHeight?: number;
  label?: string;
  fullscreen?: boolean;
  onImageUpload?: (file: File) => Promise<string>;
};

type OpenMenu = 'heading' | 'size' | 'color' | 'align' | null;
type InsertMode = 'link' | 'image' | null;
type SavedSelection = { from: number; to: number };

const TEXT_SWATCHES = [
  { label: 'Azul', value: '#3b82f6' },
  { label: 'Púrpura', value: '#9333ea' },
  { label: 'Verde', value: '#22c55e' },
  { label: 'Amarillo', value: '#f59e0b' },
  { label: 'Menta', value: '#34d399' },
  { label: 'Rojo', value: '#ef4444' },
];

const HIGHLIGHT_SWATCHES = [
  { label: 'Azul suave', value: '#dbeafe' },
  { label: 'Verde suave', value: '#dcfce7' },
  { label: 'Crema', value: '#fef9c3' },
  { label: 'Menta suave', value: '#d1fae5' },
  { label: 'Rosa suave', value: '#fee2e2' },
];

const HEADING_OPTIONS = [
  { id: 'h1', label: 'Título', level: 1 as const },
  { id: 'h2', label: 'Subtítulo', level: 2 as const },
  { id: 'h3', label: 'Sección', level: 3 as const },
  { id: 'paragraph', label: 'Texto normal', level: null },
];

const SIZE_OPTIONS = [
  { label: 'Normal', value: '' },
  { label: '12px', value: '12px' },
  { label: '14px', value: '14px' },
  { label: '16px', value: '16px' },
  { label: '18px', value: '18px' },
  { label: '24px', value: '24px' },
  { label: '32px', value: '32px' },
];

function safeColor(value: string | undefined, fallback: string) {
  if (!value) return fallback;
  if (/^#[0-9a-f]{6}$/i.test(value)) return value;
  const rgb = value.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!rgb) return fallback;
  return `#${rgb.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`;
}

function normalizeWebUrl(value: string) {
  const input = value.trim().replace(/^<|>$/g, '');
  if (!input) throw new Error('Escribe una dirección web.');
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input)) return `mailto:${input}`;
  if (/^\+?\d[\d\s().-]{6,}$/.test(input)) return `tel:${input.replace(/[^+\d]/g, '')}`;
  if (input.startsWith('//')) return new URL(`https:${input}`).href;
  if (input.startsWith('#') || input.startsWith('/')) return input;
  const hasHostPort = /^[^/?#\s]+:\d+(?:[/?#]|$)/.test(input);
  const candidate = /^(https?:|mailto:|tel:)/i.test(input)
    ? input
    : /^[a-z][a-z\d+.-]*:/i.test(input) && !hasHostPort
      ? input
      : `https://${input}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error('Ese enlace no parece válido. Prueba con ejemplo.com.');
  }
  if (!['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) {
    throw new Error('Usa una dirección web, un correo o un teléfono.');
  }
  return url.href;
}

function normalizeImageUrl(value: string) {
  const url = normalizeWebUrl(value);
  if (!/^https?:\/\//i.test(url)) throw new Error('Para imágenes usa una dirección web pública.');
  return url.replace(/^http:\/\//i, 'https://');
}

export function RichTextEditor({
  value = '',
  onChange,
  placeholder = 'Escribe aquí…',
  minHeight = 160,
  label = 'Editor de texto',
  fullscreen = true,
  onImageUpload,
}: RichTextEditorProps) {
  const id = useId();
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [insertMode, setInsertMode] = useState<InsertMode>(null);
  const [insertUrl, setInsertUrl] = useState('');
  const [insertError, setInsertError] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [imageUploading, setImageUploading] = useState(false);
  const savedSelection = useRef<SavedSelection | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const colorPickerRef = useRef<HTMLInputElement>(null);
  const highlightPickerRef = useRef<HTMLInputElement>(null);
  const imageFileRef = useRef<HTMLInputElement>(null);
  const fullscreenDialogRef = useRef<HTMLDialogElement>(null);

  const editor = useEditor({
    extensions: createRichTextExtensions(),
    content: sanitizeRichTextHtml(value),
    onUpdate: ({ editor: instance }) => onChange?.(instance.getHTML()),
    editorProps: {
      attributes: {
        class: 'rte-content',
        role: 'textbox',
        'aria-multiline': 'true',
        'data-placeholder': placeholder,
        'aria-label': label,
      },
      transformPastedHTML: (html) => sanitizeRichTextHtml(html),
    },
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current || current.isDestroyed) return null;
      const pAttrs = current.getAttributes('paragraph');
      const hAttrs = current.getAttributes('heading');
      const textAttrs = current.getAttributes('textStyle');
      const align = (pAttrs.textAlign || hAttrs.textAlign || 'left') as 'left' | 'center' | 'right' | 'justify';
      const heading = current.isActive('heading', { level: 1 })
        ? 'h1'
        : current.isActive('heading', { level: 2 })
          ? 'h2'
          : current.isActive('heading', { level: 3 })
            ? 'h3'
            : 'paragraph';
      const rawText = current.getText().trim();
      return {
        heading,
        bold: current.isActive('bold'),
        italic: current.isActive('italic'),
        underline: current.isActive('underline'),
        strike: current.isActive('strike'),
        code: current.isActive('codeBlock'),
        bullet: current.isActive('bulletList'),
        ordered: current.isActive('orderedList'),
        quote: current.isActive('blockquote'),
        link: current.isActive('link'),
        align,
        fontSize: textAttrs.fontSize || '',
        textColor: safeColor(textAttrs.color, '#3b82f6'),
        highlightColor: safeColor(current.getAttributes('highlight').color, ''),
        hasHighlight: current.isActive('highlight'),
        hasColor: Boolean(textAttrs.color),
        canUndo: current.can().undo(),
        canRedo: current.can().redo(),
        inTable: current.isActive('table') || current.isActive('tableCell') || current.isActive('tableHeader'),
        words: rawText ? rawText.split(/\s+/).filter(Boolean).length : 0,
        chars: current.getText().length,
      };
    },
  });

  useEffect(() => {
    const safeValue = sanitizeRichTextHtml(value);
    if (editor && !editor.isDestroyed && !editor.isFocused && safeValue !== editor.getHTML()) {
      editor.commands.setContent(safeValue, { emitUpdate: false });
    }
  }, [value, editor]);

  useEffect(() => {
    if (!openMenu) return undefined;
    const onPointerDown = (event: MouseEvent) => {
      if (shellRef.current && !shellRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  useEffect(() => {
    const dialog = fullscreenDialogRef.current;
    if (!dialog) return;
    if (isFullscreen && !dialog.open) {
      dialog.showModal();
      requestAnimationFrame(() => editor?.commands.focus());
    } else if (!isFullscreen && dialog.open) {
      dialog.close();
    }
  }, [isFullscreen, editor]);

  if (!editor || !state) return null;

  const headingLabel = HEADING_OPTIONS.find((opt) => opt.id === state.heading)?.label || 'Texto normal';
  const AlignIcon =
    state.align === 'center'
      ? AlignCenter
      : state.align === 'right'
        ? AlignRight
        : state.align === 'justify'
          ? AlignJustify
          : AlignLeft;

  const openInsertPanel = (mode: 'link' | 'image') => {
    setOpenMenu(null);
    savedSelection.current = { from: editor.state.selection.from, to: editor.state.selection.to };
    setInsertMode(mode);
    setInsertUrl(mode === 'link' ? editor.getAttributes('link').href || '' : '');
    setInsertError('');
    setImageAlt('');
  };

  const uploadAndInsertImage = async (file: File) => {
    if (!onImageUpload || imageUploading) return;
    setImageUploading(true);
    setInsertError('');
    try {
      const optimized = await optimizeCommercialImage(file);
      const url = await onImageUpload(optimized);
      const sel = savedSelection.current || { from: editor.state.selection.from, to: editor.state.selection.to };
      editor.chain().focus().setTextSelection(sel).setImage({ src: url, alt: imageAlt.trim() || file.name }).run();
      setInsertMode(null);
      setImageAlt('');
    } catch (cause) {
      setInsertError(cause instanceof Error ? cause.message : 'No se pudo subir la imagen.');
    } finally {
      setImageUploading(false);
    }
  };

  const dockToolbar = (
    <div className="rte-dock" role="toolbar" aria-label={`Herramientas de ${label}`}>
      {/* Estilo de texto (Encabezado / Título / Subtítulo / Párrafo) */}
      <div className="rte-menu-anchor">
        <button
          type="button"
          className={`rte-trigger${openMenu === 'heading' ? ' is-open' : ''}`}
          aria-expanded={openMenu === 'heading'}
          aria-haspopup="menu"
          onClick={() => setOpenMenu((cur) => (cur === 'heading' ? null : 'heading'))}
        >
          <span>{headingLabel}</span>
          <ChevronDown size={13} aria-hidden="true" />
        </button>
        {openMenu === 'heading' && (
          <div className="rte-popover rte-popover-list" role="menu" aria-label="Tipo de texto">
            {HEADING_OPTIONS.map((opt) => {
              const active = state.heading === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  className={`rte-menu-item${active ? ' is-active' : ''}`}
                  data-level={opt.id}
                  onClick={() => {
                    if (opt.level) editor.chain().focus().toggleHeading({ level: opt.level }).run();
                    else editor.chain().focus().setParagraph().run();
                    setOpenMenu(null);
                  }}
                >
                  <span>{opt.label}</span>
                  {active && <Check size={14} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Tamaño */}
      <div className="rte-menu-anchor">
        <button
          type="button"
          className={`rte-trigger rte-trigger-size${openMenu === 'size' ? ' is-open' : ''}`}
          aria-expanded={openMenu === 'size'}
          aria-haspopup="menu"
          onClick={() => setOpenMenu((cur) => (cur === 'size' ? null : 'size'))}
        >
          <span>{state.fontSize || 'Normal'}</span>
          <ChevronDown size={13} aria-hidden="true" />
        </button>
        {openMenu === 'size' && (
          <div className="rte-popover rte-popover-list" role="menu" aria-label="Tamaño de texto">
            {SIZE_OPTIONS.map((opt) => {
              const active = state.fontSize === opt.value;
              return (
                <button
                  key={opt.label}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  className={`rte-menu-item${active ? ' is-active' : ''}`}
                  onClick={() => {
                    editor.chain().focus().setMark('textStyle', { fontSize: opt.value || null }).run();
                    setOpenMenu(null);
                  }}
                >
                  <span>{opt.label}</span>
                  {active && <Check size={14} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <span className="rte-divider" aria-hidden="true" />

      {/* Swatch Color y Resaltado */}
      <div className="rte-menu-anchor">
        <button
          type="button"
          className={`rte-trigger rte-trigger-swatch${openMenu === 'color' ? ' is-open' : ''}`}
          aria-expanded={openMenu === 'color'}
          aria-haspopup="true"
          aria-label="Color y resaltado"
          title="Color y resaltado"
          onClick={() => setOpenMenu((cur) => (cur === 'color' ? null : 'color'))}
        >
          <span
            className="rte-swatch-preview"
            style={{ backgroundColor: state.hasColor ? state.textColor : '#3b82f6' }}
          />
          <ChevronDown size={13} aria-hidden="true" />
        </button>
        {openMenu === 'color' && (
          <div className="rte-popover rte-popover-colors" role="group" aria-label="Paleta de color y resaltado">
            <div className="rte-color-group">
              <span className="rte-color-label">Color</span>
              <div className="rte-swatches">
                <button
                  type="button"
                  className="rte-swatch is-clear"
                  title="Quitar color"
                  aria-label="Quitar color de texto"
                  onClick={() => {
                    editor.chain().focus().unsetColor().run();
                    setOpenMenu(null);
                  }}
                >
                  <Ban size={13} />
                </button>
                {TEXT_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.value}
                    type="button"
                    className={`rte-swatch${state.hasColor && state.textColor.toLowerCase() === swatch.value ? ' is-active' : ''}`}
                    style={{ backgroundColor: swatch.value }}
                    title={swatch.label}
                    aria-label={`Color ${swatch.label}`}
                    onClick={() => {
                      editor.chain().focus().setColor(swatch.value).run();
                      setOpenMenu(null);
                    }}
                  />
                ))}
                <button
                  type="button"
                  className="rte-swatch is-plus"
                  title="Elegir otro color"
                  aria-label="Elegir color personalizado"
                  onClick={() => colorPickerRef.current?.click()}
                >
                  <Plus size={14} />
                </button>
                <input
                  ref={colorPickerRef}
                  type="color"
                  hidden
                  value={state.textColor}
                  onChange={(event) => editor.chain().focus().setColor(event.target.value).run()}
                />
              </div>
            </div>
            <div className="rte-color-group">
              <span className="rte-color-label">Resaltado</span>
              <div className="rte-swatches">
                <button
                  type="button"
                  className="rte-swatch is-clear"
                  title="Quitar resaltado"
                  aria-label="Quitar resaltado"
                  onClick={() => {
                    editor.chain().focus().unsetHighlight().run();
                    setOpenMenu(null);
                  }}
                >
                  <Ban size={13} />
                </button>
                {HIGHLIGHT_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.value}
                    type="button"
                    className={`rte-swatch${state.hasHighlight && state.highlightColor.toLowerCase() === swatch.value ? ' is-active' : ''}`}
                    style={{ backgroundColor: swatch.value }}
                    title={swatch.label}
                    aria-label={`Resaltado ${swatch.label}`}
                    onClick={() => {
                      editor.chain().focus().toggleHighlight({ color: swatch.value }).run();
                      setOpenMenu(null);
                    }}
                  />
                ))}
                <button
                  type="button"
                  className="rte-swatch is-plus"
                  title="Elegir otro resaltado"
                  aria-label="Elegir resaltado personalizado"
                  onClick={() => highlightPickerRef.current?.click()}
                >
                  <Plus size={14} />
                </button>
                <input
                  ref={highlightPickerRef}
                  type="color"
                  hidden
                  value={state.highlightColor || '#fef08a'}
                  onChange={(event) => editor.chain().focus().toggleHighlight({ color: event.target.value }).run()}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      <span className="rte-divider" aria-hidden="true" />

      {/* Formato inline */}
      <button type="button" className="rte-icon-btn" aria-pressed={state.bold} title="Negrita" aria-label="Negrita" onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={15} /></button>
      <button type="button" className="rte-icon-btn" aria-pressed={state.underline} title="Subrayado" aria-label="Subrayado" onClick={() => editor.chain().focus().toggleUnderline().run()}><UnderlineIcon size={15} /></button>
      <button type="button" className="rte-icon-btn" aria-pressed={state.italic} title="Cursiva" aria-label="Cursiva" onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={15} /></button>
      <button type="button" className="rte-icon-btn" aria-pressed={state.strike} title="Tachado" aria-label="Tachado" onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough size={15} /></button>
      <button type="button" className="rte-icon-btn" aria-pressed={state.code} title="Bloque de código" aria-label="Bloque de código" onClick={() => editor.chain().focus().toggleCodeBlock().run()}><Code2 size={15} /></button>

      <span className="rte-divider" aria-hidden="true" />

      {/* Listas y alineación */}
      <button type="button" className="rte-icon-btn" aria-pressed={state.bullet} title="Viñetas" aria-label="Lista con viñetas" onClick={() => editor.chain().focus().toggleBulletList().run()}><List size={15} /></button>
      <button type="button" className="rte-icon-btn" aria-pressed={state.ordered} title="Numeración" aria-label="Lista numerada" onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered size={15} /></button>

      <div className="rte-menu-anchor">
        <button
          type="button"
          className={`rte-icon-btn rte-align-trigger${openMenu === 'align' ? ' is-open' : ''}`}
          aria-expanded={openMenu === 'align'}
          aria-haspopup="true"
          title="Alineación"
          aria-label="Alineación de texto"
          onClick={() => setOpenMenu((cur) => (cur === 'align' ? null : 'align'))}
        >
          <AlignIcon size={15} />
          <ChevronDown size={11} aria-hidden="true" />
        </button>
        {openMenu === 'align' && (
          <div className="rte-popover rte-popover-strip" role="group" aria-label="Opciones de alineación">
            <button type="button" className="rte-icon-btn" aria-pressed={state.align === 'left'} title="Izquierda" aria-label="Alinear a la izquierda" onClick={() => { editor.chain().focus().setTextAlign('left').run(); setOpenMenu(null); }}><AlignLeft size={15} /></button>
            <button type="button" className="rte-icon-btn" aria-pressed={state.align === 'center'} title="Centro" aria-label="Centrar" onClick={() => { editor.chain().focus().setTextAlign('center').run(); setOpenMenu(null); }}><AlignCenter size={15} /></button>
            <button type="button" className="rte-icon-btn" aria-pressed={state.align === 'right'} title="Derecha" aria-label="Alinear a la derecha" onClick={() => { editor.chain().focus().setTextAlign('right').run(); setOpenMenu(null); }}><AlignRight size={15} /></button>
            <button type="button" className="rte-icon-btn" aria-pressed={state.align === 'justify'} title="Justificado" aria-label="Justificar" onClick={() => { editor.chain().focus().setTextAlign('justify').run(); setOpenMenu(null); }}><AlignJustify size={15} /></button>
          </div>
        )}
      </div>

      <span className="rte-divider" aria-hidden="true" />

      {/* Enlace, cita, tabla, limpiar */}
      <button type="button" className="rte-icon-btn" aria-pressed={state.link} title="Enlace" aria-label="Insertar enlace" onClick={() => openInsertPanel('link')}><Link2 size={15} /></button>
      <button type="button" className="rte-icon-btn" aria-pressed={state.quote} title="Cita" aria-label="Cita" onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote size={15} /></button>
      <button type="button" className="rte-icon-btn" aria-pressed={state.inTable} title="Insertar tabla / columnas" aria-label="Insertar tabla" onClick={() => editor.chain().focus().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run()}><Table2 size={15} /></button>
      {onImageUpload && (
        <button type="button" className="rte-icon-btn" title="Insertar imagen" aria-label="Insertar imagen" onClick={() => openInsertPanel('image')}><ImagePlus size={15} /></button>
      )}
      <button type="button" className="rte-icon-btn" title="Limpiar formato" aria-label="Limpiar formato" onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}><Eraser size={15} /></button>

      <span className="rte-divider" aria-hidden="true" />

      <button type="button" className="rte-icon-btn" disabled={!state.canUndo} title="Deshacer" aria-label="Deshacer" onClick={() => editor.chain().focus().undo().run()}><Undo2 size={15} /></button>
      <button type="button" className="rte-icon-btn" disabled={!state.canRedo} title="Rehacer" aria-label="Rehacer" onClick={() => editor.chain().focus().redo().run()}><Redo2 size={15} /></button>

      {fullscreen && !isFullscreen && (
        <button type="button" className="rte-icon-btn rte-expand-btn" title="Pantalla completa" aria-label="Abrir editor a pantalla completa" onClick={() => setIsFullscreen(true)}><Maximize2 size={15} /></button>
      )}
    </div>
  );

  const tableBar = state.inTable && (
    <div className="rte-table-bar" role="group" aria-label="Editar tabla">
      <span>Tabla</span>
      <button type="button" onClick={() => editor.chain().focus().addRowAfter().run()}><Rows3 size={13} /> + Fila</button>
      <button type="button" onClick={() => editor.chain().focus().addColumnAfter().run()}><Columns3 size={13} /> + Columna</button>
      <button type="button" className="is-danger" onClick={() => editor.chain().focus().deleteRow().run()}>Quitar fila</button>
      <button type="button" className="is-danger" onClick={() => editor.chain().focus().deleteColumn().run()}>Quitar columna</button>
      <button type="button" className="is-danger" onClick={() => editor.chain().focus().deleteTable().run()}><Trash2 size={13} /> Borrar</button>
    </div>
  );

  const insertForm = insertMode && (
    <form
      className="rte-insert-bar"
      onSubmit={(event) => {
        event.preventDefault();
        try {
          const url = insertMode === 'image' ? normalizeImageUrl(insertUrl) : normalizeWebUrl(insertUrl);
          const sel = savedSelection.current || { from: editor.state.selection.from, to: editor.state.selection.to };
          const chain = editor.chain().focus().setTextSelection(sel);
          if (insertMode === 'link') {
            if (sel.from === sel.to) chain.setLink({ href: url }).insertContent(url).run();
            else chain.setLink({ href: url }).run();
          } else {
            chain.setImage({ src: url, alt: imageAlt.trim() || 'Imagen' }).run();
          }
          setInsertMode(null);
          setInsertUrl('');
          setInsertError('');
        } catch (cause) {
          setInsertError(cause instanceof Error ? cause.message : 'Dirección inválida.');
        }
      }}
    >
      <input
        id={`${id}-insert-url`}
        type="text"
        aria-label={insertMode === 'link' ? 'Dirección del enlace' : 'Dirección de la imagen'}
        autoFocus
        value={insertUrl}
        onChange={(event) => { setInsertUrl(event.target.value); setInsertError(''); }}
        placeholder={insertMode === 'link' ? 'Pega enlace (ejemplo.com)' : 'URL de imagen'}
      />
      {insertMode === 'image' && onImageUpload && (
        <>
          <input
            ref={imageFileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            hidden
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) void uploadAndInsertImage(file);
            }}
          />
          <button type="button" className="rte-pill-btn" disabled={imageUploading} onClick={() => imageFileRef.current?.click()}>
            {imageUploading ? <LoaderCircle size={13} className="rte-spin" /> : <ImagePlus size={13} />} Subir
          </button>
        </>
      )}
      <button type="submit" className="rte-pill-btn is-primary" disabled={imageUploading}><Check size={13} /> Insertar</button>
      <button type="button" className="rte-pill-btn" onClick={() => setInsertMode(null)}><X size={13} /></button>
      {insertError && <span className="rte-insert-error" role="alert">{insertError}</span>}
    </form>
  );

  const surface = (
    <div className="rte-surface">
      <EditorContent editor={editor} />
      <BubbleMenu
        editor={editor}
        className="rte-bubble-menu"
        updateDelay={100}
        shouldShow={({ editor: cur, from, to }) => from !== to && !cur.isActive('codeBlock')}
      >
        <button type="button" className="rte-icon-btn" aria-pressed={state.bold} aria-label="Negrita" onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={14} /></button>
        <button type="button" className="rte-icon-btn" aria-pressed={state.italic} aria-label="Cursiva" onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={14} /></button>
        <button type="button" className="rte-icon-btn" aria-pressed={state.underline} aria-label="Subrayado" onClick={() => editor.chain().focus().toggleUnderline().run()}><UnderlineIcon size={14} /></button>
        <button type="button" className="rte-icon-btn" aria-pressed={state.strike} aria-label="Tachado" onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough size={14} /></button>
        <button type="button" className="rte-icon-btn" aria-pressed={state.link} aria-label="Enlace" onClick={() => openInsertPanel('link')}><Link2 size={14} /></button>
      </BubbleMenu>
      <footer className="rte-footer" aria-label="Recuento del contenido">
        <span>{state.words} {state.words === 1 ? 'palabra' : 'palabras'}</span>
        <span>{state.chars} {state.chars === 1 ? 'carácter' : 'caracteres'}</span>
      </footer>
    </div>
  );

  return (
    <div
      ref={shellRef}
      className="rte-shell"
      style={{ '--rte-min-height': `${minHeight}px` } as React.CSSProperties}
    >
      {!isFullscreen && (
        <>
          {dockToolbar}
          {tableBar}
          {insertForm}
          {surface}
        </>
      )}

      <dialog
        ref={fullscreenDialogRef}
        className="rte-fullscreen-dialog"
        aria-label={label}
        onCancel={(event) => {
          event.preventDefault();
          setIsFullscreen(false);
        }}
        onClose={() => setIsFullscreen(false)}
      >
        {isFullscreen && (
          <div className="rte-fullscreen-inner">
            <header className="rte-fullscreen-head">
              <strong>{label}</strong>
              <button type="button" className="rte-pill-btn" onClick={() => setIsFullscreen(false)}>
                <X size={14} /> Cerrar
              </button>
            </header>
            {dockToolbar}
            {tableBar}
            {insertForm}
            {surface}
          </div>
        )}
      </dialog>
    </div>
  );
}
