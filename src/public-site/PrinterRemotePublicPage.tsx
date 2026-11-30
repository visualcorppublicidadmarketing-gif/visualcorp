import { useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { PrinterRemoteControl } from '../features/tools/printer-remote/PrinterRemoteControl';

export function PrinterRemotePublicPage() {
  const { code: paramCode } = useParams<{ code?: string }>();
  const [searchParams] = useSearchParams();
  const code = paramCode || searchParams.get('code') || undefined;

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Control de impresora (LETOP) · Visual Corp';
    return () => {
      document.title = previousTitle;
    };
  }, []);

  return (
    <main className="vc-pr-public">
      <div className="vc-pr-public-inner">
        <header className="vc-pr-public-header">
          <Link className="vc-pr-public-brand" to="/herramientas" aria-label="Visual Corp, herramientas">
            <span className="vc-pr-public-wordmark-pill">
              <img src="/brand/visualcorp-wordmark.png" alt="Visual Corp" />
            </span>
            <span className="vc-pr-public-brand-text">
              <strong>Control LETOP (Galaxy)</strong>
              <small>Mando móvil de taller</small>
            </span>
          </Link>

          <Link className="vc-pr-public-back" to="/herramientas">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Herramientas</span>
          </Link>
        </header>

        <PrinterRemoteControl mode="mobile-direct" initialCode={code} />
      </div>
    </main>
  );
}
