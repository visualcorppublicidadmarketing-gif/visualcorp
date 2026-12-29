import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { syncManualAccessCookie } from './manualAccessCookie';

export type DesignGroupAccess = { id: string; name: string; branch_id: string; role: 'advisor' | 'designer' };
export type AccessProfile = { key: string; name: string; role: string };
export type PermissionMap = Record<string, Record<string, boolean>>;
export type BranchScope = {
  branch_id: string | null;
  branch_name: string | null;
  branch_code: string | null;
  role: string;
  profile_key: string;
  permissions: PermissionMap;
};
export type WorkHourEntry = {
  weekday: number;
  is_open: boolean;
  opens_at: string | null;
  closes_at: string | null;
};
export type WorkExceptionEntry = {
  work_date: string;
  kind: 'open' | 'closed';
  opens_at: string | null;
  closes_at: string | null;
  note: string;
  personal: boolean;
} | null;

type AccessRequestStatus = 'idle' | 'recorded' | 'dismissed' | 'unavailable' | 'error';

export type AuthContextValue = {
  session: any;
  user: any;
  roles: string[];
  profiles: AccessProfile[];
  permissions: PermissionMap;
  branchScopes: BranchScope[];
  designGroups: DesignGroupAccess[];
  organizationId: string | null;
  loading: boolean;
  accessError: string;
  accessRequestStatus: AccessRequestStatus;
  workAccessOpen: boolean;
  workHours: WorkHourEntry[];
  workException: WorkExceptionEntry;
  refreshAccess: (currentSession?: any) => Promise<void>;
  hasPermission: (module: string, action: string, branchId?: string | null) => boolean;
  allowedBranchIds: (module: string, action: string) => string[] | null;
  sendSignInLink: (email: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const AUTH_CACHE_KEY = 'vc-auth-cache-v1';
const AUTH_CACHE_TTL_MS = 10 * 60 * 1000;
// Keep an already verified session visible through a short connection outage.
const ACCESS_RETRY_GRACE_MS = 120_000;

type CachedAccess = {
  userId: string;
  organizationId: string | null;
  roles: string[];
  profiles: AccessProfile[];
  permissions: PermissionMap;
  branchScopes: BranchScope[];
  hasScopePayload: boolean;
  designGroups: DesignGroupAccess[];
  ts: number;
};

function readActiveStoredUserId(): string | null {
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith('sb-') || !key.endsWith('-auth-token')) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const userId = parsed?.user?.id || parsed?.currentSession?.user?.id || null;
      if (typeof userId === 'string' && userId) return userId;
    }
  } catch {
    return null;
  }
  return null;
}

function readCachedAccess(): CachedAccess | null {
  try {
    if (typeof window === 'undefined' || !supabase) return null;
    const raw = window.sessionStorage.getItem(AUTH_CACHE_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw) as CachedAccess;
    if (!cached?.userId || typeof cached.ts !== 'number') return null;
    if (Date.now() - cached.ts > AUTH_CACHE_TTL_MS) return null;
    const storedUserId = readActiveStoredUserId();
    if (!storedUserId || storedUserId !== cached.userId) return null;
    return cached;
  } catch {
    return null;
  }
}

function writeCachedAccess(payload: CachedAccess | null) {
  try {
    if (typeof window === 'undefined') return;
    if (!payload) window.sessionStorage.removeItem(AUTH_CACHE_KEY);
    else window.sessionStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(payload));
  } catch {
    /* sessionStorage unavailable; continue without cache. */
  }
}

const hasExplicitModuleAccess = (module: string) => ['inventory', 'inventory_costs', 'catalog_admin'].includes(module);

function scopeGrantsPermission(scope: BranchScope, module: string, action: string): boolean {
  if (hasExplicitModuleAccess(module)) return scope.permissions?.[module]?.[action] === true;
  if (scope.role === 'owner') return true;
  if (scope.permissions?.[module]?.[action] === true) return true;
  return action === 'view' && scope.permissions?.[module]?.edit === true;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const initialCache = useMemo(() => readCachedAccess(), []);
  const [session, setSession] = useState<any>(() => (initialCache ? { user: { id: initialCache.userId } } : null));
  const [roles, setRoles] = useState<string[]>(() => initialCache?.roles || []);
  const [profiles, setProfiles] = useState<AccessProfile[]>(() => initialCache?.profiles || []);
  const [permissions, setPermissions] = useState<PermissionMap>(() => initialCache?.permissions || {});
  const [designGroups, setDesignGroups] = useState<DesignGroupAccess[]>(() => initialCache?.designGroups || []);
  const [branchScopes, setBranchScopes] = useState<BranchScope[]>(() => initialCache?.branchScopes || []);
  const [hasScopePayload, setHasScopePayload] = useState<boolean>(() => Boolean(initialCache?.hasScopePayload));
  const [organizationId, setOrganizationId] = useState<string | null>(() => initialCache?.organizationId || null);
  const [workAccessOpen, setWorkAccessOpen] = useState(true);
  const [workHours, setWorkHours] = useState<WorkHourEntry[]>([]);
  const [workException, setWorkException] = useState<WorkExceptionEntry>(null);
  const [loading, setLoading] = useState(Boolean(supabase) && !initialCache);
  const [accessError, setAccessError] = useState('');
  const [accessRequestStatus, setAccessRequestStatus] = useState<AccessRequestStatus>('idle');
  const sessionRef = useRef<any>(initialCache ? { user: { id: initialCache.userId } } : null);
  const accessRequestRef = useRef(0);
  const lastVerifiedAccessRef = useRef(initialCache?.ts || 0);
  const inFlightRefreshRef = useRef<{ userId: string; accessToken: string; promise: Promise<void> } | null>(null);
  const lastInvitationClaimAtRef = useRef(0);
  const recordedAccessRequestRef = useRef(false);

  const resetAccessState = useCallback((nextOrgId: string | null = null, keepScheduleOpen = true) => {
    setRoles([]);
    setProfiles([]);
    setPermissions({});
    setBranchScopes([]);
    setDesignGroups([]);
    setHasScopePayload(false);
    setOrganizationId(nextOrgId);
    if (keepScheduleOpen) {
      setWorkAccessOpen(true);
      setWorkHours([]);
      setWorkException(null);
    }
  }, []);

  const refreshAccess = useCallback(async (currentSession?: any) => {
    if (!supabase) { setLoading(false); return; }
    const previousSession = sessionRef.current;
    const nextSession = currentSession === undefined ? previousSession : currentSession;
    const prevUserId = previousSession?.user?.id || '';
    const nextUserId = nextSession?.user?.id || '';
    const nextToken = String(nextSession?.access_token || '');
    const userChanged = prevUserId !== nextUserId;

    if (!nextUserId || userChanged) {
      inFlightRefreshRef.current = null;
    } else if (
      inFlightRefreshRef.current
      && inFlightRefreshRef.current.userId === nextUserId
      && (!nextToken || inFlightRefreshRef.current.accessToken === nextToken)
    ) {
      return inFlightRefreshRef.current.promise;
    }

    const requestId = ++accessRequestRef.current;
    sessionRef.current = nextSession;
    setSession((previous: any) => previous?.user?.id === nextSession?.user?.id
      && previous?.access_token === nextSession?.access_token
      ? previous
      : nextSession);

    if (userChanged) {
      lastVerifiedAccessRef.current = 0;
      recordedAccessRequestRef.current = false;
      setAccessRequestStatus('idle');
    }

    if (!nextSession?.user) {
      inFlightRefreshRef.current = null;
      writeCachedAccess(null);
      syncManualAccessCookie(null, []);
      resetAccessState(null, true);
      setAccessError('');
      setLoading(false);
      return;
    }
    if (userChanged) {
      resetAccessState(null, true);
      setAccessError('');
      setLoading(true);
    }

    const runPromise = (async () => {
      try {
        const now = Date.now();
        if (userChanged || now - lastInvitationClaimAtRef.current >= 30_000) {
          lastInvitationClaimAtRef.current = now;
          try { await supabase.rpc('claim_organization_access_invitations'); } catch { /* Access loading still uses the existing permission check. */ }
          if (requestId !== accessRequestRef.current) return;
        }
        const { data, error, status } = await supabase.rpc('get_my_visualcorp_access');
        if (requestId !== accessRequestRef.current) return;
        if (error) {
          // Never retain access on an explicit authentication or permission denial.
          if ((status === 0 || status >= 500) && lastVerifiedAccessRef.current
            && Date.now() - lastVerifiedAccessRef.current < ACCESS_RETRY_GRACE_MS) return;
          writeCachedAccess(null);
          syncManualAccessCookie(null, []);
          resetAccessState(null, false);
          setAccessError('No pudimos comprobar tus permisos. Revisa tu conexión e inténtalo de nuevo.');
          return;
        }
        const access = data || {};
        const nextDesignGroups: DesignGroupAccess[] = Array.isArray(access.design_groups) ? access.design_groups : [];
        setDesignGroups(previous => JSON.stringify(previous) === JSON.stringify(nextDesignGroups) ? previous : nextDesignGroups);
        const withinBusinessSchedule = access.work_access_open !== false;
        const nextWorkHours: WorkHourEntry[] = Array.isArray(access.work_hours) ? access.work_hours : [];
        const nextWorkException: WorkExceptionEntry = access.work_exception || null;
        setWorkAccessOpen(withinBusinessSchedule);
        setWorkHours((previous) => JSON.stringify(previous) === JSON.stringify(nextWorkHours) ? previous : nextWorkHours);
        setWorkException((previous) => JSON.stringify(previous) === JSON.stringify(nextWorkException) ? previous : nextWorkException);

        const assigned: AccessProfile[] = Array.isArray(access.roles) ? access.roles : [];
        const nextRoles = [...new Set<string>(assigned.map((profile) => profile.role).filter(Boolean))];
        if (assigned.length) {
          recordedAccessRequestRef.current = false;
          setAccessRequestStatus('idle');
        } else if (!recordedAccessRequestRef.current) {
          const metadata = nextSession.user.app_metadata;
          const usesGoogle = metadata?.provider === 'google' || metadata?.providers?.includes('google');
          if (usesGoogle) {
            let status: AccessRequestStatus = 'error';
            try {
              const { data: request, error: requestError } = await supabase.rpc('record_my_access_request');
              if (!requestError && request?.status === 'recorded') status = 'recorded';
              if (!requestError && request?.status === 'dismissed') status = 'dismissed';
              if (!requestError && request?.status === 'already_has_access') status = 'unavailable';
            } catch { /* Keep the access check usable if recording fails. */ }
            if (requestId !== accessRequestRef.current) return;
            recordedAccessRequestRef.current = status === 'recorded';
            setAccessRequestStatus(status);
          } else {
            setAccessRequestStatus('unavailable');
          }
        }
        syncManualAccessCookie(nextSession, nextRoles);
        const nextPermissions: PermissionMap = access.permissions || {};
        const hasScopes = Array.isArray(access.branch_scopes);
        const nextBranchScopes: BranchScope[] = hasScopes ? access.branch_scopes : [];
        setProfiles((previous) => JSON.stringify(previous) === JSON.stringify(assigned) ? previous : assigned);
        setRoles((previous) => JSON.stringify(previous) === JSON.stringify(nextRoles) ? previous : nextRoles);
        setPermissions((previous) => JSON.stringify(previous) === JSON.stringify(nextPermissions) ? previous : nextPermissions);
        setBranchScopes((previous) => JSON.stringify(previous) === JSON.stringify(nextBranchScopes) ? previous : nextBranchScopes);
        setHasScopePayload(hasScopes);
        setOrganizationId(access.organization_id || null);
        setAccessError('');
        lastVerifiedAccessRef.current = Date.now();
        writeCachedAccess({
          userId: nextUserId,
          organizationId: access.organization_id || null,
          roles: nextRoles,
          profiles: assigned,
          permissions: nextPermissions,
          branchScopes: nextBranchScopes,
          hasScopePayload: hasScopes,
          designGroups: nextDesignGroups,
          ts: Date.now(),
        });
      } catch {
        if (requestId === accessRequestRef.current) {
          if (lastVerifiedAccessRef.current
            && Date.now() - lastVerifiedAccessRef.current < ACCESS_RETRY_GRACE_MS) return;
          writeCachedAccess(null);
          syncManualAccessCookie(null, []);
          resetAccessState(null, false);
          setAccessError('No pudimos comprobar tus permisos. Revisa tu conexión e inténtalo de nuevo.');
        }
      } finally {
        if (inFlightRefreshRef.current?.promise === runPromise) {
          inFlightRefreshRef.current = null;
        }
        if (requestId === accessRequestRef.current) setLoading(false);
      }
    })();

    inFlightRefreshRef.current = {
      userId: nextUserId,
      accessToken: nextToken,
      promise: runPromise,
    };
    return runPromise;
  }, [resetAccessState]);

  useEffect(() => {
    if (!supabase) { setLoading(false); return undefined; }
    let alive = true;
    let authEventSeen = false;
    supabase.auth.getSession().then(({ data }) => {
      if (alive && !authEventSeen) void refreshAccess(data.session);
    }).catch(() => {
      if (alive && !authEventSeen) {
        setAccessError('No pudimos comprobar tus permisos. Revisa tu conexión e inténtalo de nuevo.');
        setLoading(false);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      authEventSeen = true;
      if (alive) setTimeout(() => { if (alive) void refreshAccess(currentSession); }, 0);
    });
    const refreshVisible = () => {
      const now = Date.now();
      if (document.visibilityState === 'visible'
        && now - lastVerifiedAccessRef.current >= 60_000) {
        void refreshAccess();
      }
    };
    window.addEventListener('focus', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    const interval = window.setInterval(() => { if (document.visibilityState === 'visible') void refreshAccess(); }, 60_000);
    return () => {
      alive = false; listener.subscription.unsubscribe(); window.removeEventListener('focus', refreshVisible);
      document.removeEventListener('visibilitychange', refreshVisible); window.clearInterval(interval);
    };
  }, [refreshAccess]);

  const hasPermission = useCallback((module: string, action: string, branchId?: string | null): boolean => {
    if (hasScopePayload) {
      if (branchId === undefined) {
        return branchScopes.some((scope) => scopeGrantsPermission(scope, module, action));
      }
      if (branchId === null) {
        return branchScopes.some((scope) => scope.branch_id === null && scopeGrantsPermission(scope, module, action));
      }
      return branchScopes.some(
        (scope) => (scope.branch_id === null || scope.branch_id === branchId) && scopeGrantsPermission(scope, module, action),
      );
    }
    if (hasExplicitModuleAccess(module)) return false;
    return roles.includes('owner') || permissions?.[module]?.[action] === true || (action === 'view' && permissions?.[module]?.edit === true);
  }, [hasScopePayload, branchScopes, roles, permissions]);

  const allowedBranchIds = useCallback((module: string, action: string): string[] | null => {
    if (hasScopePayload) {
      if (branchScopes.some((scope) => scope.branch_id === null && scopeGrantsPermission(scope, module, action))) {
        return null;
      }
      const ids = branchScopes
        .filter((scope) => Boolean(scope.branch_id) && scopeGrantsPermission(scope, module, action))
        .map((scope) => scope.branch_id as string);
      return [...new Set(ids)];
    }
    if (hasExplicitModuleAccess(module)) return [];
    const allowed = roles.includes('owner') || permissions?.[module]?.[action] === true || (action === 'view' && permissions?.[module]?.edit === true);
    return allowed ? null : [];
  }, [hasScopePayload, branchScopes, roles, permissions]);

  const value = useMemo<AuthContextValue>(() => ({
    session,
    user: session?.user || null,
    roles,
    profiles,
    permissions,
    branchScopes,
    designGroups,
    organizationId,
    loading,
    accessError,
    accessRequestStatus,
    workAccessOpen,
    workHours,
    workException,
    refreshAccess,
    hasPermission,
    allowedBranchIds,
    sendSignInLink: async (email: string) => {
      if (!supabase) throw new Error('La conexión con Supabase todavía no está configurada.');
      const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: `${window.location.origin}${window.location.pathname}` } });
      if (error) throw error;
    },
    signInWithGoogle: async () => {
      if (!supabase) throw new Error('La conexión con Supabase todavía no está configurada.');
      const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${window.location.origin}${window.location.pathname}` } });
      if (error) throw error;
    },
    signOut: async () => {
      writeCachedAccess(null);
      if (supabase) await supabase.auth.signOut();
    },
  }), [
    session,
    roles,
    profiles,
    permissions,
    branchScopes,
    designGroups,
    organizationId,
    loading,
    accessError,
    accessRequestStatus,
    workAccessOpen,
    workHours,
    workException,
    refreshAccess,
    hasPermission,
    allowedBranchIds,
  ]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return value;
}
