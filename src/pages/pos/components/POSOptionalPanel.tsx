import { Component, lazy, Suspense, useMemo, useState, type ReactNode } from 'react';

const RichTextEditor = lazy(() => import('../../../components/studio/RichTextEditor').then(module => ({ default: module.RichTextEditor })));

export class POSOptionalPanel extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function plainText(html: string) {
  if (typeof DOMParser === 'undefined') return '';
  const document = new DOMParser().parseFromString(html.replace(/<\/p>|<\/div>|<br\s*\/?>/gi, '\n'), 'text/html');
  return document.body.textContent?.trim() || '';
}

function textToHtml(text: string) {
  return '<p>' + text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>') + '</p>';
}

export function POSBriefEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [basicText, setBasicText] = useState<string | null>(null);
  const text = useMemo(() => plainText(value), [value]);
  const fallback = <label>Descripción del trabajo
    <textarea rows={6} value={basicText ?? text} placeholder="Describe el diseño, materiales, ubicación y acabados."
      onChange={event => { setBasicText(event.target.value); onChange(textToHtml(event.target.value)); }}/>
    <small>Modo de texto básico. Al editar se reemplaza el formato enriquecido.</small>
  </label>;
  if (basicText !== null) return fallback;
  return <POSOptionalPanel fallback={fallback}>
    <Suspense fallback={fallback}>
      <RichTextEditor label="Descripción enriquecida" value={value} onChange={onChange} minHeight={150}
        placeholder="Describe el diseño, materiales, ubicación, acabados o solicitudes del cliente…"/>
    </Suspense>
  </POSOptionalPanel>;
}
