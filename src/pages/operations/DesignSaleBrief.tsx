import { useEffect, useState } from 'react';
import { RichTextContent } from '../../components/commercial/RichTextContent';
import { fetchDesignSaleBrief } from '../../lib/productionHub';

export function DesignSaleBrief({ jobId, refresh }: { jobId: string; refresh: number }) {
  const [brief, setBrief] = useState<Awaited<ReturnType<typeof fetchDesignSaleBrief>>>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setBrief(null);
    setError('');
    setLoading(true);
    void fetchDesignSaleBrief(jobId).then(data => {
      if (active) setBrief(data);
    }).catch(cause => {
      if (active) setError(cause?.message || 'No se pudo consultar el brief.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [jobId, refresh]);

  return (
    <section className="design-workflow design-workflow-brief" aria-label="Brief y adjuntos del POS">
      <strong>Brief y adjuntos del POS</strong>
      {loading && <div className="design-workflow-feedback is-pending" role="status">Cargando brief…</div>}
      {error && <div className="design-workflow-feedback is-error" role="alert">{error}</div>}
      {brief && <>
        {brief.html && brief.html !== '<p></p>'
          ? <div className="design-workflow-brief-content"><RichTextContent html={brief.html} /></div>
          : <span className="design-workflow-empty">Sin brief adicional.</span>}
        {['pending_upload', 'partial', 'repair_required'].includes(brief.assetStatus) &&
          <div className="design-workflow-feedback is-pending" role="status">Hay adjuntos pendientes de sincronizar desde POS.</div>}
        {brief.assets.length > 0 ? <ul className="design-workflow-attachments">{brief.assets.map(asset => {
          const url = asset.signed_url || asset.external_url;
          return <li key={asset.id}>
            {typeof url === 'string' && /^https?:\/\//i.test(url)
              ? <a href={url} target="_blank" rel="noopener noreferrer">{asset.title || 'Abrir adjunto'}</a>
              : <span>{asset.title || 'Adjunto sin enlace disponible'}</span>}
            {asset.description && <small>{asset.description}</small>}
          </li>;
        })}</ul> : <span>Sin adjuntos disponibles.</span>}
      </>}
    </section>
  );
}
