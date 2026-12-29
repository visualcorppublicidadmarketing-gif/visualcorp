import type { InstallationWorkOrder } from '../../lib/geospatialProximity';

export type WorkshopScheduleEventKind = 'production' | 'installation' | 'delivery' | 'deadline';

export type WorkshopVisit = {
  id: string; job_id: string; quantity: number; arrival_at: string | null;
  estimated_minutes: number; status: 'draft' | 'authorized' | 'active' | 'completed' | 'cancelled';
  personnel_validated: boolean; equipment_validated: boolean; access_validated: boolean;
  site_height_m: number | null; started_at: string | null; completed_at: string | null;
  agreement_review_required: boolean; agreement_reviewed_by: string | null;
  client_accepted: boolean; assigned_users: string[]; note: string; updated_at: string;
};

export interface WorkshopScheduleJob extends InstallationWorkOrder {
  visits?: WorkshopVisit[];
  personNames?: Record<string,string>;
  visitLabel?: string;
  installationDay?: string;
  deliveryDay?: string;
  serviceType?: 'installation' | 'delivery' | 'pickup' | 'unknown';
  tasks?: { id: string; area: string; areaCode: string; owner: string; ownerId: string | null; date: string; title: string; status: string; updatedAt?: string; plannedStart?: string; plannedEnd?: string; fixed?: boolean }[];
  areaLabel?: string;
  currentStepTitle?: string;
  mapsUrl?: string;
  installationAt?: string | null;
  deliveryDueAt?: string | null;
  workDueAt?: string | null;
}

export interface WorkshopScheduleEvent {
  id: string;
  jobId: string;
  date: string;
  title: string;
  kind: WorkshopScheduleEventKind;
  code: string;
  clientName: string;
  areaLabel: string;
  status: string;
  time?: string;
  address?: string;
  hasMapLocation: boolean;
}

export function getWorkshopTodayKey(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value || '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}

export function getWorkshopScheduleDate(job: InstallationWorkOrder) {
  return job.executionDate || job.scheduledDate || '';
}

export function hasWorkshopMapLocation(job: InstallationWorkOrder) {
  return Number.isFinite(job.lat) && Number.isFinite(job.lng)
    && Math.abs(job.lat as number) <= 90
    && Math.abs(job.lng as number) <= 180
    && (job.lat !== 0 || job.lng !== 0);
}
