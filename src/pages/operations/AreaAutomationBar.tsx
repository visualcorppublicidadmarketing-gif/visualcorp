import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCheck,
  Inbox,
  Layers,
  Loader2,
  MessageCircle,
  Play,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabaseClient';
import {
  type AreaCode,
  PRODUCTION_AREA_LIST,
  emitProductionChanged,
} from '../../lib/productionHub';
import {
  type ArtQueueLike,
  buildWhatsAppReadyUrl,
  computeItemSqm,
  matchProductionJobsWithArtQueue,
} from '../../features/tools/printer-remote/fleetProductionIntel';
import './area-automation-bar.css';

export interface LinkedArtSnapshot {
  thumbUrl: string | null;
  artStatus: string | null;
  artSqm: number | null;
  artInkMl: number | null;
  artMaterialCode: string | null;
  artPrintedAt: string | null;
  customerPhone: string | null;
}

interface LinkedArtRow extends ArtQueueLike {
  id: string;
  thumb_path?: string | null;
  status?: string | null;
}

/**
 * Shared non-blocking hook that cross-references production jobs with recent
 * fleet_art_queue entries and lazily signs WebP thumbnails from art-queue-thumbs.
 */
export function useLinkedArtQueue(
  organizationId: string | null | undefined,
  jobs: Array<{
    id: string;
    sale_code?: string | null;
    order_code?: string | null;
    title?: string | null;
    customer_name?: string | null;
  }>,
): Record<string, LinkedArtSnapshot> {
  const [artRows, setArtRows] = useState<LinkedArtRow[]>([]);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const signedCacheRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    let active = true;
    if (!supabase || !organizationId) {
      setArtRows([]);
      return undefined;
    }
    void supabase
      .from('fleet_art_queue')
      .select(
        'id,file_name,job_title,order_code,customer_name,customer_phone,material_code,total_sqm,status,printed_at,detected_at,thumb_path,tiff_meta',
      )
      .eq('organization_id', organizationId)
      .order('detected_at', { ascending: false })
      .limit(120)
      .then(({ data, error }) => {
        if (!active || error || !Array.isArray(data)) return;
        setArtRows(data as LinkedArtRow[]);
      });
    return () => {
      active = false;
    };
  }, [organizationId, jobs.length]);

  const matchedByJob = useMemo(() => {
    if (!jobs.length || !artRows.length) return {};
    return matchProductionJobsWithArtQueue(
      jobs.map((j) => ({
        id: j.id,
        job_code: j.sale_code ?? j.order_code ?? null,
        order_code: j.sale_code ?? j.order_code ?? null,
        title: j.title ?? null,
        customer_name: j.customer_name ?? null,
      })),
      artRows,
    );
  }, [jobs, artRows]);

  useEffect(() => {
    let active = true;
    if (!supabase) return undefined;
    const missingPaths = Array.from(
      new Set(
        Object.values(matchedByJob)
          .map((art) => art.thumb_path || '')
          .filter((p) => p && !signedCacheRef.current.has(p)),
      ),
    ).slice(0, 36);
    if (!missingPaths.length) return undefined;

    void Promise.all(
      missingPaths.map(async (path) => {
        if (!supabase) return null;
        const { data } = await supabase.storage
          .from('art-queue-thumbs')
          .createSignedUrl(path, 3600);
        return data?.signedUrl ? ([path, data.signedUrl] as const) : null;
      }),
    ).then((pairs) => {
      if (!active) return;
      const updates: Record<string, string> = {};
      for (const pair of pairs) {
        if (!pair) continue;
        signedCacheRef.current.set(pair[0], pair[1]);
        updates[pair[0]] = pair[1];
      }
      if (Object.keys(updates).length) {
        setThumbUrls((prev) => ({ ...prev, ...updates }));
      }
    });

    return () => {
      active = false;
    };
  }, [matchedByJob]);

  return useMemo(() => {
    const out: Record<string, LinkedArtSnapshot> = {};
    for (const [jobId, art] of Object.entries(matchedByJob)) {
      const tp = art.thumb_path || '';
      const url = tp ? thumbUrls[tp] || signedCacheRef.current.get(tp) || null : null;
      const inkMl = Number(art.tiff_meta?.inkEstimate?.totalMl || 0);
      out[jobId] = {
        thumbUrl: url,
        artStatus: art.status || null,
        artSqm: computeItemSqm(art) || null,
        artInkMl: inkMl > 0 ? inkMl : null,
        artMaterialCode: art.material_code || null,
        artPrintedAt: art.printed_at || null,
        customerPhone: art.customer_phone || null,
      };
    }
    return out;
  }, [matchedByJob, thumbUrls]);
}

export interface AreaAutomationBarProps {
  activeAreaCode: 'ALL' | AreaCode;
  showAreaSwitcher?: boolean;
  pendingHandoffStepIds: string[];
  readyToStartStepIds: string[];
  printedToCompleteSteps: Array<{ stepId: string; title: string }>;
  readyToNotifyJobs: Array<{
    title: string;
    code: string;
    customer: string;
    phone?: string | null;
  }>;
  canAct: boolean;
  onChanged: () => Promise<void> | void;
}

export function AreaAutomationBar({
  activeAreaCode,
  showAreaSwitcher = true,
  pendingHandoffStepIds,
  readyToStartStepIds,
  printedToCompleteSteps,
  readyToNotifyJobs,
  canAct,
  onChanged,
}: AreaAutomationBarProps) {
  const [runningKey, setRunningKey] = useState<string | null>(null);

  const runBatchReceive = async () => {
    if (!supabase || !canAct || runningKey || pendingHandoffStepIds.length === 0) return;
    setRunningKey('receive');
    let ok = 0;
    let fail = 0;
    for (const stepId of pendingHandoffStepIds.slice(0, 20)) {
      const { error } = await supabase.rpc('receive_production_job_step', {
        p_step_id: stepId,
        p_note: 'Recibido en lote desde automatización de área',
      });
      if (error) fail += 1;
      else ok += 1;
    }
    setRunningKey(null);
    if (ok > 0) {
      emitProductionChanged();
      await onChanged();
    }
    if (fail > 0) {
      toast.warning(`Se recibieron ${ok} etapa(s); ${fail} requirieron apertura manual.`);
    } else {
      toast.success(`Se recibieron ${ok} traspaso(s) pendiente(s).`);
    }
  };

  const runBatchCompletePrinted = async () => {
    if (!supabase || !canAct || runningKey || printedToCompleteSteps.length === 0) return;
    setRunningKey('complete_printed');
    let ok = 0;
    let fail = 0;
    for (const item of printedToCompleteSteps.slice(0, 20)) {
      const { error } = await supabase.rpc('transition_production_job_step', {
        p_step_id: item.stepId,
        p_action: 'complete',
        p_note: 'Auto-completado: arte confirmado impreso en RIP',
        p_assigned_to: null,
      });
      if (error) fail += 1;
      else ok += 1;
    }
    setRunningKey(null);
    if (ok > 0) {
      emitProductionChanged();
      await onChanged();
    }
    if (fail > 0) {
      toast.warning(`Se cerraron ${ok} impresión(es); ${fail} requieren revisión manual.`);
    } else {
      toast.success(`Auto-cerradas ${ok} etapa(s) ya impresas en RIP.`);
    }
  };

  const runBatchStartReady = async () => {
    if (!supabase || !canAct || runningKey || readyToStartStepIds.length === 0) return;
    setRunningKey('start_ready');
    let ok = 0;
    let fail = 0;
    for (const stepId of readyToStartStepIds.slice(0, 15)) {
      const { error } = await supabase.rpc('transition_production_job_step', {
        p_step_id: stepId,
        p_action: 'start',
        p_note: '',
        p_assigned_to: null,
      });
      if (error) fail += 1;
      else ok += 1;
    }
    setRunningKey(null);
    if (ok > 0) {
      emitProductionChanged();
      await onChanged();
    }
    if (fail > 0) {
      toast.warning(`Se iniciaron ${ok} trabajo(s); ${fail} requirieron apertura manual.`);
    } else {
      toast.success(`${ok} trabajo(s) listos iniciados en esta área.`);
    }
  };

  const handleBatchNotifyReady = async () => {
    if (readyToNotifyJobs.length === 0) return;
    const first = readyToNotifyJobs[0];
    const firstPhoneJob = readyToNotifyJobs.find((j) => Boolean(String(j.phone || '').trim()));
    if (firstPhoneJob) {
      const wa = buildWhatsAppReadyUrl({
        job_title: firstPhoneJob.title,
        order_code: firstPhoneJob.code,
        customer_name: firstPhoneJob.customer,
        customer_phone: firstPhoneJob.phone,
      });
      if (wa.message && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(wa.message).catch(() => {});
      }
      if (wa.hasPhone && wa.waUrl) {
        window.open(wa.waUrl, '_blank', 'noopener,noreferrer');
        toast.success(`WhatsApp abierto para ${firstPhoneJob.customer} (+${readyToNotifyJobs.length - 1} más).`);
        return;
      }
    }
    const summaryText = readyToNotifyJobs
      .slice(0, 10)
      .map((j) => `• ${j.code}: ${j.title} (${j.customer})`)
      .join('\n');
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(`Trabajos listos para entregar:\n${summaryText}`).catch(() => {});
    }
    toast.success(`Resumen de ${readyToNotifyJobs.length} trabajo(s) listo(s) copiado (ej. ${first.code}).`);
  };

  const hasActions =
    (canAct &&
      (pendingHandoffStepIds.length > 0 ||
        printedToCompleteSteps.length > 0 ||
        readyToStartStepIds.length > 0)) ||
    readyToNotifyJobs.length > 0;

  if (!showAreaSwitcher && !hasActions) return null;

  return (
    <section className="vc-area-auto-bar" aria-label="Flujo rápido de áreas y automatizaciones">
      {showAreaSwitcher && (
        <nav className="vc-area-auto-areas" aria-label="Cambio rápido de área">
          <Link
            to="/operaciones/coordinacion-trabajos"
            className={`vc-area-auto-chip ${activeAreaCode === 'ALL' ? 'is-active' : ''}`}
          >
            <Layers size={13} aria-hidden="true" />
            <span>Coordinación</span>
          </Link>
          {PRODUCTION_AREA_LIST.map((area) => {
            const Icon = area.icon;
            return (
              <Link
                key={area.code}
                to={`/operaciones/trabajos/${area.slug}`}
                className={`vc-area-auto-chip ${activeAreaCode === area.code ? 'is-active' : ''}`}
              >
                <Icon size={13} aria-hidden="true" />
                <span>{area.title}</span>
              </Link>
            );
          })}
        </nav>
      )}

      {hasActions && (
        <div className="vc-area-auto-actions">
          <span className="vc-area-auto-title">
            <Zap size={13} aria-hidden="true" />
            Automatización del área:
          </span>

          {canAct && pendingHandoffStepIds.length > 0 && (
            <button
              type="button"
              className="vc-area-auto-btn is-amber"
              disabled={runningKey !== null}
              onClick={() => void runBatchReceive()}
            >
              {runningKey === 'receive' ? <Loader2 size={13} className="animate-spin" /> : <Inbox size={13} />}
              <span>Recibir traspasos ({pendingHandoffStepIds.length})</span>
            </button>
          )}

          {canAct && printedToCompleteSteps.length > 0 && (
            <button
              type="button"
              className="vc-area-auto-btn is-emerald"
              disabled={runningKey !== null}
              onClick={() => void runBatchCompletePrinted()}
            >
              {runningKey === 'complete_printed' ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <CheckCheck size={13} />
              )}
              <span>Auto-cerrar impresos RIP ({printedToCompleteSteps.length})</span>
            </button>
          )}

          {canAct && readyToStartStepIds.length > 0 && (
            <button
              type="button"
              className="vc-area-auto-btn"
              disabled={runningKey !== null}
              onClick={() => void runBatchStartReady()}
            >
              {runningKey === 'start_ready' ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
              <span>Iniciar listos ({readyToStartStepIds.length})</span>
            </button>
          )}

          {readyToNotifyJobs.length > 0 && (
            <button
              type="button"
              className="vc-area-auto-btn is-emerald"
              disabled={runningKey !== null}
              onClick={() => void handleBatchNotifyReady()}
            >
              <MessageCircle size={13} />
              <span>Avisar listos ({readyToNotifyJobs.length})</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
