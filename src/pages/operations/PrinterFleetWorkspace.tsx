import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertTriangle, Archive, Copy, Link2, Monitor, Pencil, Plus, RefreshCw, RotateCcw, Smartphone, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AlertDialog } from '../../components/ui/DialogSystem';
import { useAuth } from '../../auth/AuthProvider';
import { supabase, supabasePublicConfig } from '../../lib/supabaseClient';
import { PrinterRemoteControl } from '../../features/tools/printer-remote/PrinterRemoteControl';
import { encodeSetupPayload } from '../../features/tools/printer-remote/protocol';
import './printer-fleet-workspace.css';

type Branch = { id: string; name: string; code: string };
type Asset = { id: string; asset_code: string; name: string; equipment_type: string; branch_id: string; manufacturer?: string; model?: string; status?: string; location?: string };
type Target = { id: string; branch_id: string; printer_asset_id: string; bridge_device_id: string | null; active: boolean };
type Device = { id: string; branch_id: string; device_type: 'windows_bridge' | 'android_controller'; display_name: string; status: 'pending' | 'active' | 'revoked'; created_at: string; last_seen_at: string | null; revoked_at: string | null };
type PairingCode = { id: string; device_type: 'windows_bridge' | 'android_controller'; printer_asset_id: string | null; created_at: string; expires_at: string; attempt_count: number; consumed_at: string | null; revoked_at: string | null };
type ProgramProfile = { id: string; target_id: string; profile_key: string; display_name: string; program_key: string; target_process_name: string; target_window_title: string; target_executable_path: string; settings: Record<string, unknown>; active: boolean };
type TriggerBinding = { id: string; target_id: string; program_profile_id: string; trigger_key: string; action_type: string; action_payload: Record<string, unknown>; enabled: boolean; requires_confirmation: boolean };
type CommandRow = { id: string; printer_asset_id: string; device_id: string; action_key: string; source: string; status: string; created_at: string; acknowledged_at: string | null; error_message: string | null };
type PageTab = 'control' | 'equipos' | 'programas' | 'historial';

const DEVICE_TYPE_LABELS = { windows_bridge: 'Puente Windows', android_controller: 'Controlador Android' } as const;
const TRIGGER_ACTIONS = ['play', 'pause_resume', 'cancel', 'macro', 'sequence'] as const;

function createPairingCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const random = crypto.getRandomValues(new Uint8Array(24));
  const body = Array.from(random, (value) => alphabet[value % alphabet.length]).join('');
  return `VC-${body.slice(0, 8)}-${body.slice(8, 16)}-${body.slice(16)}`;
}

async function digestPairingCode(code: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

function safeProfileKey(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
}

function timeLabel(value: string | null | undefined): string {
  if (!value) return 'Sin actividad registrada';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('es-EC', { dateStyle: 'medium', timeStyle: 'short' });
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

export function PrinterFleetWorkspace() {
  const { organizationId, user, roles, branchScopes, hasPermission } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [tab, setTab] = useState<PageTab>('control');
  const [assets, setAssets] = useState<Asset[]>([]);
  const [targets, setTargets] = useState<Target[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [pairings, setPairings] = useState<PairingCode[]>([]);
  const [profiles, setProfiles] = useState<ProgramProfile[]>([]);
  const [triggers, setTriggers] = useState<TriggerBinding[]>([]);
  const [commands, setCommands] = useState<CommandRow[]>([]);
  const [selectedPrinterId, setSelectedPrinterId] = useState('');
  const [selectedProfileId, setSelectedProfileId] = useState('');
  const [deviceType, setDeviceType] = useState<'windows_bridge' | 'android_controller'>('windows_bridge');
  const [activePairingCode, setActivePairingCode] = useState('');
  const [pairingPrinterId, setPairingPrinterId] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<{ title: string; description: string; action: () => Promise<void> } | null>(null);
  const [assetForm, setAssetForm] = useState({ assetCode: '', name: '', manufacturer: '', model: '', location: '' });
  const [editingAssetId, setEditingAssetId] = useState('');
  const [profileForm, setProfileForm] = useState({ name: '', programKey: '', processName: '', windowTitle: '', executablePath: '' });
  const [triggerForm, setTriggerForm] = useState({ profileId: '', key: '', action: 'play', payload: '{}', requiresConfirmation: false });

  const canManage = useMemo(() => {
    if (!branchId) return false;
    const elevated = roles.some((role) => ['owner', 'admin', 'manager'].includes(role));
    const scoped = branchScopes.some((scope) =>
      (!scope.branch_id || scope.branch_id === branchId)
      && (
        ['owner', 'admin', 'manager'].includes(scope.role)
        || scope.permissions?.printer_remote?.edit === true
      ),
    );
    return elevated || scoped || hasPermission('printer_remote', 'edit', branchId);
  }, [branchId, branchScopes, hasPermission, roles]);

  const activeAssets = useMemo(() => assets.filter((asset) => asset.status !== 'Retirado'), [assets]);
  const selectedAsset = useMemo(() => activeAssets.find((asset) => asset.id === selectedPrinterId) ?? null, [activeAssets, selectedPrinterId]);
  const selectedTarget = useMemo(() => targets.find((target) => target.printer_asset_id === selectedPrinterId && target.active) ?? null, [targets, selectedPrinterId]);
  const pairingTarget = useMemo(() => targets.find((target) => target.printer_asset_id === pairingPrinterId && target.active) ?? null, [pairingPrinterId, targets]);
  const activeBridges = useMemo(() => devices.filter((device) => device.device_type === 'windows_bridge' && device.status === 'active'), [devices]);
  const profilesForSelectedTarget = useMemo(
    () => profiles.filter((profile) => profile.target_id === selectedTarget?.id),
    [profiles, selectedTarget?.id],
  );
  const currentProfile = useMemo(
    () => profilesForSelectedTarget.find((profile) => profile.id === selectedProfileId) ?? profilesForSelectedTarget[0] ?? null,
    [profilesForSelectedTarget, selectedProfileId],
  );
  const selectedTriggerProfileId = profilesForSelectedTarget.some((profile) => profile.id === triggerForm.profileId)
    ? triggerForm.profileId
    : currentProfile?.id ?? '';
  const profileTriggers = useMemo(() => triggers.filter((trigger) => trigger.program_profile_id === currentProfile?.id && trigger.enabled), [currentProfile, triggers]);

  const refreshBranches = useCallback(async () => {
    if (!supabase || !organizationId) return;
    const { data, error: queryError } = await supabase.from('branches').select('id,name,code').eq('organization_id', organizationId).eq('active', true).order('name');
    if (queryError) throw queryError;
    const rows = (data ?? []) as Branch[];
    setBranches(rows);
    setBranchId((current) => rows.some((row) => row.id === current) ? current : rows[0]?.id ?? '');
  }, [organizationId]);

  const refreshWorkspace = useCallback(async () => {
    if (!supabase || !organizationId || !branchId) return;
    setRefreshing(true);
    setError('');
    try {
      const [assetResult, targetResult, deviceResult, pairingResult, profileResult, triggerResult, commandResult] = await Promise.all([
        supabase.from('equipment_assets').select('id,asset_code,name,equipment_type,branch_id,manufacturer,model,status,location').eq('organization_id', organizationId).eq('branch_id', branchId).or('equipment_type.ilike.%impresor%,equipment_type.ilike.%plotter%').order('name'),
        supabase.from('printer_control_targets').select('id,branch_id,printer_asset_id,bridge_device_id,active').eq('organization_id', organizationId).eq('branch_id', branchId).order('created_at', { ascending: false }),
        supabase.from('printer_controller_devices').select('id,branch_id,device_type,display_name,status,created_at,last_seen_at,revoked_at').eq('organization_id', organizationId).eq('branch_id', branchId).order('created_at', { ascending: false }),
        supabase.from('printer_pairing_codes').select('id,device_type,printer_asset_id,created_at,expires_at,attempt_count,consumed_at,revoked_at').eq('organization_id', organizationId).eq('branch_id', branchId).order('created_at', { ascending: false }).limit(20),
        supabase.from('printer_program_profiles').select('id,target_id,profile_key,display_name,program_key,target_process_name,target_window_title,target_executable_path,settings,active').eq('organization_id', organizationId).eq('branch_id', branchId).eq('active', true).order('display_name'),
        supabase.from('printer_trigger_bindings').select('id,target_id,program_profile_id,trigger_key,action_type,action_payload,enabled,requires_confirmation').eq('organization_id', organizationId).eq('branch_id', branchId).eq('enabled', true).order('trigger_key'),
        supabase.from('printer_remote_commands').select('id,printer_asset_id,device_id,action_key,source,status,created_at,acknowledged_at,error_message').eq('organization_id', organizationId).eq('branch_id', branchId).order('created_at', { ascending: false }).limit(80),
      ]);
      const failed = [assetResult, targetResult, deviceResult, pairingResult, profileResult, triggerResult, commandResult].find((result) => result.error);
      if (failed?.error) throw failed.error;
      const nextAssets = (assetResult.data ?? []) as Asset[];
      const nextTargets = (targetResult.data ?? []) as Target[];
      const nextProfiles = (profileResult.data ?? []) as ProgramProfile[];
      setAssets(nextAssets);
      setTargets(nextTargets);
      setDevices((deviceResult.data ?? []) as Device[]);
      setPairings((pairingResult.data ?? []) as PairingCode[]);
      setProfiles(nextProfiles);
      setTriggers((triggerResult.data ?? []) as TriggerBinding[]);
      setCommands((commandResult.data ?? []) as CommandRow[]);
      const nextActiveAssets = nextAssets.filter((asset) => asset.status !== 'Retirado');
      setSelectedPrinterId((current) => nextActiveAssets.some((asset) => asset.id === current) ? current : nextActiveAssets[0]?.id ?? '');
      setSelectedProfileId((current) => nextProfiles.some((profile) => profile.id === current) ? current : nextProfiles[0]?.id ?? '');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cargar el registro de control.');
    } finally {
      setRefreshing(false);
    }
  }, [branchId, organizationId]);

  useEffect(() => {
    let alive = true;
    if (!supabase || !organizationId) return;
    void refreshBranches().catch((reason) => {
      if (alive) setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las sucursales.');
    });
    return () => { alive = false; };
  }, [organizationId, refreshBranches]);

  useEffect(() => { void refreshWorkspace(); }, [refreshWorkspace]);

  useEffect(() => {
    if (currentProfile?.id && selectedProfileId !== currentProfile.id) setSelectedProfileId(currentProfile.id);
  }, [currentProfile?.id, selectedProfileId]);

  useEffect(() => {
    if (pairingPrinterId && !assets.some((asset) => asset.id === pairingPrinterId && asset.status !== 'Retirado')) setPairingPrinterId('');
  }, [assets, pairingPrinterId]);

  const ensureTarget = useCallback(async (printerId: string) => {
    if (!supabase || !organizationId || !branchId || !user?.id) throw new Error('Falta la sesión de usuario o la sucursal.');
    const existing = targets.find((target) => target.printer_asset_id === printerId && target.active);
    if (existing) return existing;
    const historical = targets.find((target) => target.printer_asset_id === printerId && !target.active);
    if (historical) {
      const { data, error: restoreError } = await supabase.from('printer_control_targets')
        .update({ bridge_device_id: null, active: true })
        .eq('id', historical.id)
        .select('id,branch_id,printer_asset_id,bridge_device_id,active')
        .single();
      if (restoreError) throw restoreError;
      await refreshWorkspace();
      return data as Target;
    }
    const { data, error: insertError } = await supabase.from('printer_control_targets').insert({
      organization_id: organizationId,
      branch_id: branchId,
      printer_asset_id: printerId,
      bridge_device_id: null,
      active: true,
      created_by: user.id,
    }).select('id,branch_id,printer_asset_id,bridge_device_id,active').single();
    if (insertError) throw insertError;
    await refreshWorkspace();
    return data as Target;
  }, [branchId, organizationId, refreshWorkspace, targets, user?.id]);

  const saveAsset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !organizationId || !branchId || !user?.id || !assetForm.assetCode.trim() || !assetForm.name.trim()) return;
    if (editingAssetId && !assets.some((asset) => asset.id === editingAssetId && asset.branch_id === branchId)) {
      setError('La impresora que editabas ya no pertenece a la sucursal activa. Vuelve a seleccionarla antes de guardar.');
      cancelAssetEdit();
      return;
    }
    setBusy(true);
    setError('');
    const assetDetails = {
      asset_code: assetForm.assetCode.trim().toUpperCase(),
      name: assetForm.name.trim(),
      manufacturer: assetForm.manufacturer.trim(),
      model: assetForm.model.trim(),
      location: assetForm.location.trim(),
    };
    let saveError: { message: string } | null = null;
    let savedId = editingAssetId;
    if (editingAssetId) {
      const { error: updateError } = await supabase.rpc('update_printer_control_asset_metadata', {
        p_asset_id: editingAssetId,
        p_asset_code: assetDetails.asset_code,
        p_name: assetDetails.name,
        p_manufacturer: assetDetails.manufacturer,
        p_model: assetDetails.model,
        p_location: assetDetails.location,
      });
      saveError = updateError;
    } else {
      const { data, error: insertError } = await supabase.from('equipment_assets').insert({
        organization_id: organizationId,
        branch_id: branchId,
        ...assetDetails,
        equipment_type: 'Impresora',
        status: 'Por verificar',
        condition: 'Sin revisar',
        notes: 'Activo agregado desde Control de impresoras. Confirmar ficha técnica e instalación.',
        created_by: user.id,
      }).select('id').single();
      saveError = insertError;
      savedId = data?.id || '';
    }
    setBusy(false);
    if (saveError) { setError(saveError.message); return; }
    const wasEditing = Boolean(editingAssetId);
    setEditingAssetId('');
    setAssetForm({ assetCode: '', name: '', manufacturer: '', model: '', location: '' });
    await refreshWorkspace();
    if (savedId) setSelectedPrinterId(savedId);
    toast.success(wasEditing ? 'Ficha de impresora actualizada.' : 'Impresora agregada al registro de activos.');
  };

  const editAsset = (asset: Asset) => {
    setEditingAssetId(asset.id);
    setAssetForm({
      assetCode: asset.asset_code,
      name: asset.name,
      manufacturer: asset.manufacturer || '',
      model: asset.model || '',
      location: asset.location || '',
    });
  };

  const cancelAssetEdit = () => {
    setEditingAssetId('');
    setAssetForm({ assetCode: '', name: '', manufacturer: '', model: '', location: '' });
  };

  const retireAsset = async (asset: Asset) => {
    if (!supabase || !canManage) return;
    const { error: retireError } = await supabase.rpc('retire_printer_control_asset', { p_asset_id: asset.id });
    if (retireError) { setError(retireError.message); return; }
    setConfirm(null);
    if (selectedPrinterId === asset.id) setSelectedPrinterId('');
    if (editingAssetId === asset.id) cancelAssetEdit();
    if (pairingPrinterId === asset.id) setActivePairingCode('');
    await refreshWorkspace();
    toast.success('Impresora retirada; su ficha y su historial se conservaron.');
  };

  const restoreAsset = async (asset: Asset) => {
    if (!supabase || !canManage) return;
    setBusy(true);
    const { error: restoreError } = await supabase.rpc('restore_printer_control_asset', { p_asset_id: asset.id });
    setBusy(false);
    if (restoreError) { setError(restoreError.message); return; }
    await refreshWorkspace();
    toast.success('Impresora reactivada como «Por verificar». Asigna su puente cuando confirmes el equipo.');
  };

  const createPairing = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !organizationId || !branchId || !user?.id || !canManage) return;
    const printerId = deviceType === 'windows_bridge' && pairingPrinterId ? pairingPrinterId : null;
    setBusy(true);
    setError('');
    try {
      if (printerId) {
        if (assets.some((asset) => asset.id === printerId && asset.status === 'Retirado')) {
          throw new Error('Esta impresora está retirada. Reactívala antes de vincular un puente.');
        }
        const linked = targets.find((target) => target.printer_asset_id === printerId && target.active && target.bridge_device_id);
        if (linked && !devices.some((device) => device.id === linked.bridge_device_id && device.device_type === 'windows_bridge')) {
          throw new Error('Esta impresora conserva un vínculo sin registro de dispositivo. Libéralo antes de emparejar otra PC.');
        }
        await ensureTarget(printerId);
      }
      const code = createPairingCode();
      const codeDigest = await digestPairingCode(code);
      const { error: insertError } = await supabase.from('printer_pairing_codes').insert({
        organization_id: organizationId,
        branch_id: branchId,
        printer_asset_id: printerId,
        device_type: deviceType,
        code_digest: codeDigest,
        issued_by: user.id,
      });
      if (insertError) throw insertError;
      setActivePairingCode(code);
      setPairingPrinterId(printerId ?? '');
      await refreshWorkspace();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo emitir el código de emparejamiento.');
    } finally {
      setBusy(false);
    }
  };

  const revokePairing = async (pairing: PairingCode) => {
    if (!supabase) return;
    const { error: updateError } = await supabase.from('printer_pairing_codes').update({ revoked_at: new Date().toISOString() }).eq('id', pairing.id);
    if (updateError) { setError(updateError.message); return; }
    await refreshWorkspace();
  };

  const revokeDevice = async (device: Device) => {
    if (!supabase) return;
    const { error: updateError } = await supabase.from('printer_controller_devices').update({ status: 'revoked', revoked_at: new Date().toISOString() }).eq('id', device.id);
    if (updateError) { setError(updateError.message); return; }
    setConfirm(null);
    await refreshWorkspace();
    toast.success('Dispositivo revocado. El acceso se bloquea en la autorización de sucursal.');
  };

  const releaseBridge = async (target: Target) => {
    if (!supabase || !target.bridge_device_id) return;
    const { error: updateError } = await supabase.from('printer_control_targets').update({ bridge_device_id: null }).eq('id', target.id);
    if (updateError) { setError(updateError.message); return; }
    setConfirm(null);
    await refreshWorkspace();
  };

  const createProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !organizationId || !branchId || !user?.id || !selectedPrinterId || !profileForm.name.trim() || !profileForm.programKey.trim()) return;
    setBusy(true);
    setError('');
    const profileKey = safeProfileKey(profileForm.programKey);
    if (!profileKey) {
      setBusy(false);
      setError('La clave debe incluir letras o números.');
      return;
    }
    try {
      const target = selectedTarget ?? await ensureTarget(selectedPrinterId);
      const { data, error: insertError } = await supabase.from('printer_program_profiles').insert({
        organization_id: organizationId,
        branch_id: branchId,
        target_id: target.id,
        profile_key: profileKey,
        display_name: profileForm.name.trim(),
        program_key: profileForm.programKey.trim(),
        target_process_name: profileForm.processName.trim(),
        target_window_title: profileForm.windowTitle.trim(),
        target_executable_path: profileForm.executablePath.trim(),
        settings: {},
        created_by: user.id,
      }).select('id').single();
      if (insertError) throw insertError;
      setProfileForm({ name: '', programKey: '', processName: '', windowTitle: '', executablePath: '' });
      await refreshWorkspace();
      if (data?.id) setSelectedProfileId(data.id);
      toast.success('Perfil de programa guardado.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar el perfil de programa.');
    } finally {
      setBusy(false);
    }
  };

  const createTrigger = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const triggerProfileId = selectedTriggerProfileId;
    if (!supabase || !organizationId || !branchId || !user?.id || !selectedPrinterId || !triggerProfileId || !triggerForm.key.trim()) return;
    let actionPayload: Record<string, unknown>;
    try {
      const parsed = JSON.parse(triggerForm.payload) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('El payload debe ser un objeto JSON.');
      actionPayload = parsed as Record<string, unknown>;
      if (new TextEncoder().encode(JSON.stringify(actionPayload)).length > 16_000) {
        throw new Error('Los datos del trigger superan el límite de 16 KB.');
      }
      if ((triggerForm.action === 'macro' || triggerForm.action === 'sequence') && (typeof actionPayload.target !== 'string' || !actionPayload.target.trim())) {
        throw new Error('Para una macro o secuencia, indica el ID calibrado de ese botón en la PC puente.');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Payload JSON inválido.');
      return;
    }
    setBusy(true);
    setError('');
    const triggerKey = safeProfileKey(triggerForm.key);
    if (!triggerKey) {
      setBusy(false);
      setError('La clave del trigger debe incluir letras o números.');
      return;
    }
    try {
      const target = selectedTarget ?? await ensureTarget(selectedPrinterId);
      const { error: insertError } = await supabase.from('printer_trigger_bindings').insert({
        organization_id: organizationId,
        branch_id: branchId,
        target_id: target.id,
        program_profile_id: triggerProfileId,
        trigger_key: triggerKey,
        action_type: triggerForm.action,
        action_payload: actionPayload,
        enabled: true,
        requires_confirmation: triggerForm.requiresConfirmation,
        created_by: user.id,
      });
      if (insertError) throw insertError;
      setTriggerForm((current) => ({ ...current, key: '', payload: '{}', requiresConfirmation: false }));
      await refreshWorkspace();
      toast.success('Trigger agregado al perfil.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar el trigger.');
    } finally {
      setBusy(false);
    }
  };

  const assignBridge = async (printerId: string, deviceId: string) => {
    if (!supabase || !canManage || !branchId) return;
    const existing = targets.find((target) => target.printer_asset_id === printerId && target.active);
    if (!existing && !deviceId) return;
    if (existing?.bridge_device_id === (deviceId || null)) return;
    const apply = async () => {
      setBusy(true);
      try {
        const target = existing ?? await ensureTarget(printerId);
        const { error: updateError } = await supabase.from('printer_control_targets').update({ bridge_device_id: deviceId || null }).eq('id', target.id);
        if (updateError) throw updateError;
        setConfirm(null);
        await refreshWorkspace();
        toast.success(deviceId ? 'Puente asignado a la impresora.' : 'Puente desvinculado.');
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'No se pudo asignar el puente.');
      } finally {
        setBusy(false);
      }
    };
    if (existing?.bridge_device_id) {
      const asset = assets.find((row) => row.id === printerId);
      const deviceName = devices.find((device) => device.id === existing.bridge_device_id)?.display_name || 'puente actual';
      setConfirm({
        title: deviceId ? 'Reasignar puente' : 'Desvincular puente',
        description: deviceId
          ? `La impresora ${asset?.name || ''} cambiará de ${deviceName} al puente seleccionado.`
          : `La impresora ${asset?.name || ''} dejará de recibir órdenes remotas desde ${deviceName}.`,
        action: apply,
      });
      return;
    }
    await apply();
  };

  const disableTrigger = async (trigger: TriggerBinding) => {
    if (!supabase) return;
    const { error: updateError } = await supabase.from('printer_trigger_bindings').update({ enabled: false }).eq('id', trigger.id);
    if (updateError) { setError(updateError.message); return; }
    await refreshWorkspace();
  };

  const copyActiveCode = async () => {
    const ok = await copyText(activePairingCode);
    if (ok) toast.success('Código copiado. Vence en 24 horas y se puede usar una sola vez.');
    else toast.error('No se pudo copiar el código.');
  };

  const copyActiveSetupKey = async () => {
    if (!supabasePublicConfig.url || !supabasePublicConfig.key) {
      toast.error('No está disponible la configuración pública de conexión.');
      return;
    }
    const setupKey = encodeSetupPayload({
      code: activePairingCode,
      url: supabasePublicConfig.url,
      key: supabasePublicConfig.key,
    });
    const ok = await copyText(setupKey);
    if (ok) toast.success('Clave completa copiada para Windows o Android.');
    else toast.error('No se pudo copiar la clave completa.');
  };

  const activeCodePrinter = assets.find((asset) => asset.id === pairingPrinterId)?.name;

  return (
    <div className="vc-pr-fleet">
      <section className="vc-pr-fleet-header" aria-label="Sucursal y estado del registro">
        <div>
          <p className="vc-pr-fleet-eyebrow">CONTROL MULTISUCURSAL</p>
          <h2>Impresoras y dispositivos</h2>
          <p>Registra activos reales, vincula puentes y celulares, y define programas y botones por equipo.</p>
        </div>
        <label className="vc-pr-fleet-branch">
          <span>Sucursal activa</span>
          <select value={branchId} onChange={(event) => { setBranchId(event.target.value); setActivePairingCode(''); setSelectedProfileId(''); setPairingPrinterId(''); cancelAssetEdit(); }} disabled={!branches.length}>
            {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name} · {branch.code}</option>)}
          </select>
        </label>
      </section>

      {!supabase && <div className="vc-pr-fleet-alert is-error">Supabase no está configurado en esta instalación.</div>}
      {error && <div className="vc-pr-fleet-alert is-error" role="alert"><AlertTriangle size={17} /> <span>{error}</span><button type="button" onClick={() => setError('')} aria-label="Cerrar aviso">×</button></div>}
      {!canManage && branchId && <div className="vc-pr-fleet-alert is-info">Tu perfil puede consultar esta sucursal, pero no administrar activos, emparejamientos ni perfiles.</div>}

      <nav className="vc-pr-fleet-tabs" role="tablist" aria-label="Administración de impresoras">
        {([
          ['control', 'Control web'], ['equipos', 'Equipos y dispositivos'], ['programas', 'Programas y triggers'], ['historial', 'Órdenes e historial'],
        ] as [PageTab, string][]).map(([value, label]) => (
          <button key={value} role="tab" aria-selected={tab === value} type="button" onClick={() => setTab(value)}>{label}</button>
        ))}
        <button className="vc-pr-fleet-refresh" type="button" onClick={() => void refreshWorkspace()} disabled={refreshing} aria-label="Actualizar datos">
          <RefreshCw size={15} className={refreshing ? 'is-spinning' : ''} /> Actualizar
        </button>
      </nav>

      {tab === 'control' && (
        <>
          <div className="vc-pr-fleet-controlbar">
            <label><span>Impresora</span><select value={selectedPrinterId} onChange={(event) => setSelectedPrinterId(event.target.value)} disabled={!activeAssets.length}>
              {activeAssets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name} · {asset.asset_code}</option>)}
            </select></label>
            <label><span>Programa</span><select value={currentProfile?.id ?? ''} onChange={(event) => setSelectedProfileId(event.target.value)} disabled={!profilesForSelectedTarget.length}>
              {profilesForSelectedTarget.map((profile) => <option key={profile.id} value={profile.id}>{profile.display_name}</option>)}
            </select></label>
            <div className="vc-pr-fleet-target-state" data-connected={Boolean(selectedTarget?.bridge_device_id)}>
              <span className="vc-pr-fleet-status-dot" />
              {selectedTarget?.bridge_device_id ? 'Puente vinculado' : 'Puente pendiente'}
            </div>
          </div>
          {profileTriggers.length > 0 && <div className="vc-pr-fleet-trigger-preview"><strong>Triggers configurados</strong>{profileTriggers.map((trigger) => <span key={trigger.id}>{trigger.trigger_key} · {trigger.action_type}{trigger.requires_confirmation ? ' · confirma' : ''}</span>)}</div>}
          <PrinterRemoteControl organizationId={organizationId ?? undefined} branchId={branchId || undefined} branchName={branches.find((branch) => branch.id === branchId)?.name} targetId={selectedTarget?.id} programProfileId={currentProfile?.id} printerAssetId={selectedPrinterId || undefined} />
          {!activeAssets.length && <div className="vc-pr-fleet-empty">{assets.length ? 'Todas las impresoras están retiradas. Reactiva una ficha desde “Equipos y dispositivos” para volver a controlarla.' : 'Aún no hay activos de impresora en esta sucursal. Registra los equipos reales en “Equipos y dispositivos”.'}</div>}
        </>
      )}

      {tab === 'equipos' && (
        <div className="vc-pr-fleet-grid">
          <section className="vc-pr-fleet-card">
            <div className="vc-pr-fleet-card-title"><PrinterIcon /><div><h3>Activos de impresión</h3><p>El registro usa equipos existentes; los datos técnicos se completan con el inventario real.</p></div></div>
            <div className="vc-pr-fleet-table-wrap"><table><thead><tr><th>Activo</th><th>Modelo</th><th>Ubicación</th><th>Puente</th><th>Acciones</th></tr></thead><tbody>
              {assets.map((asset) => {
                const target = targets.find((row) => row.printer_asset_id === asset.id && row.active)
                  ?? targets.find((row) => row.printer_asset_id === asset.id);
                const bridge = devices.find((device) => device.id === target?.bridge_device_id);
                return <tr key={asset.id}>
                  <td><strong>{asset.name}</strong><small>{asset.asset_code} · {asset.manufacturer || 'Fabricante pendiente'} {asset.model || ''}</small></td>
                  <td>{asset.equipment_type}{asset.status ? ` · ${asset.status}` : ''}</td>
                  <td>{asset.location || 'Pendiente'}</td>
                  <td>
                    <span className={`vc-pr-fleet-pill ${bridge?.status === 'active' && asset.status !== 'Retirado' ? 'is-online' : 'is-muted'}`}>{asset.status === 'Retirado' ? 'Retirada' : bridge?.status === 'active' ? bridge.display_name : target?.bridge_device_id ? 'Puente revocado' : 'Sin vincular'}</span>
                    <label className="vc-pr-fleet-bridge-select"><span className="sr-only">Puente Windows para {asset.name}</span><select
                      aria-label={`Puente Windows para ${asset.name}`}
                      value={asset.status !== 'Retirado' && target?.active && activeBridges.some((device) => device.id === target?.bridge_device_id) ? target.bridge_device_id ?? '' : ''}
                      onChange={(event) => void assignBridge(asset.id, event.target.value)}
                      disabled={!canManage || busy || asset.status === 'Retirado'}
                    ><option value="">Sin puente asignado</option>{activeBridges.map((device) => <option key={device.id} value={device.id}>{device.display_name}</option>)}</select></label>
                  </td>
                  <td><div className="vc-pr-fleet-asset-actions">
                    <button type="button" className="vc-pr-fleet-small" onClick={() => editAsset(asset)} disabled={!canManage || busy} aria-label={`Editar ${asset.name}`}><Pencil size={14} /> Editar</button>
                    {asset.status === 'Retirado'
                      ? <button type="button" className="vc-pr-fleet-small" onClick={() => void restoreAsset(asset)} disabled={!canManage || busy}><RotateCcw size={14} /> Reactivar</button>
                      : <button type="button" className="vc-pr-fleet-small is-danger" onClick={() => setConfirm({ title: `Retirar ${asset.name}`, description: 'Se quitará del control activo y se conservarán la ficha, las asignaciones históricas y las órdenes registradas.', action: () => retireAsset(asset) })} disabled={!canManage || busy}><Archive size={14} /> Retirar</button>}
                    <button type="button" className="vc-pr-fleet-small" onClick={() => { setSelectedPrinterId(asset.id); setPairingPrinterId(asset.id); setDeviceType('windows_bridge'); }} disabled={asset.status === 'Retirado'}>Configurar</button>
                  </div></td>
                </tr>;
              })}
              {!assets.length && <tr><td colSpan={5} className="vc-pr-fleet-empty-cell">No hay impresoras registradas. Agrega solo equipos existentes y confirma sus datos.</td></tr>}
            </tbody></table></div>
            <form className="vc-pr-fleet-form" onSubmit={saveAsset}>
              <h4>{editingAssetId ? 'Editar ficha de impresora' : 'Agregar impresora al registro'}</h4>
              <div className="vc-pr-fleet-form-grid">
                <label><span>Código de activo *</span><input required maxLength={80} value={assetForm.assetCode} onChange={(event) => setAssetForm({ ...assetForm, assetCode: event.target.value })} placeholder="Código interno confirmado" /></label>
                <label><span>Nombre *</span><input required maxLength={120} value={assetForm.name} onChange={(event) => setAssetForm({ ...assetForm, name: event.target.value })} placeholder="Nombre usado en el taller" /></label>
                <label><span>Fabricante</span><input maxLength={120} value={assetForm.manufacturer} onChange={(event) => setAssetForm({ ...assetForm, manufacturer: event.target.value })} /></label>
                <label><span>Modelo</span><input maxLength={120} value={assetForm.model} onChange={(event) => setAssetForm({ ...assetForm, model: event.target.value })} /></label>
                <label className="is-wide"><span>Ubicación</span><input maxLength={200} value={assetForm.location} onChange={(event) => setAssetForm({ ...assetForm, location: event.target.value })} placeholder="Área física confirmada" /></label>
              </div>
              <div className="vc-pr-fleet-form-actions"><button className="vc-pr-fleet-primary" type="submit" disabled={busy || !canManage}>{editingAssetId ? <Pencil size={15} /> : <Plus size={15} />} {editingAssetId ? 'Guardar cambios' : 'Guardar activo'}</button>{editingAssetId && <button className="vc-pr-fleet-small" type="button" onClick={cancelAssetEdit} disabled={busy}>Cancelar edición</button>}</div>
            </form>
          </section>

          <section className="vc-pr-fleet-card">
            <div className="vc-pr-fleet-card-title"><Link2 size={19} /><div><h3>Emparejar un dispositivo</h3><p>Código aleatorio de un solo uso, válido por 24 horas y guardado como hash.</p></div></div>
            <form className="vc-pr-fleet-form vc-pr-fleet-enroll" onSubmit={createPairing}>
              <label><span>Tipo de dispositivo</span><select value={deviceType} onChange={(event) => { setDeviceType(event.target.value as 'windows_bridge' | 'android_controller'); setActivePairingCode(''); setPairingPrinterId(''); }}>
                <option value="windows_bridge">PC con puente Windows</option><option value="android_controller">Celular Android de control</option>
              </select></label>
              {deviceType === 'windows_bridge' && <label><span>Impresora inicial (opcional)</span><select value={pairingPrinterId} onChange={(event) => { setPairingPrinterId(event.target.value); setActivePairingCode(''); }}>
                <option value="">Emparejar el puente con la sucursal</option>{activeAssets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name} · {asset.asset_code}</option>)}
              </select></label>}
              <p className="vc-pr-fleet-help">Empareja la PC o el celular una vez con la sucursal. La app conserva y renueva su sesión; para quitarle el acceso, revoca el dispositivo. Usa la clave completa en la primera conexión y siempre en Android. Windows 2.2.1 o posterior también acepta el código corto cuando ya tiene guardada la URL y la llave pública.</p>
              {deviceType === 'windows_bridge' && pairingTarget?.bridge_device_id && <div className="vc-pr-fleet-alert is-info">Esta impresora ya tiene una PC vinculada. Para recuperar esa misma PC, genera una clave y úsala allí. Para cambiar a otra PC, revoca la anterior y libera primero el vínculo.</div>}
              <button className="vc-pr-fleet-primary" type="submit" disabled={busy || !canManage || !branchId}><Plus size={15} /> Generar código de emparejamiento (24 h)</button>
            </form>
            {activePairingCode && <div className="vc-pr-fleet-code" role="status"><div><small>{DEVICE_TYPE_LABELS[deviceType]} · {activeCodePrinter || branches.find((branch) => branch.id === branchId)?.name || 'Sucursal'}</small><code>{activePairingCode}</code><small>Código de un solo uso; vence en 24 horas. Al conectarse, el dispositivo queda recordado hasta que lo revoques.</small></div><div className="vc-pr-fleet-code-actions"><button type="button" onClick={() => void copyActiveCode()}><Copy size={15} /> Código corto</button><button type="button" className="is-primary" onClick={() => void copyActiveSetupKey()}><Copy size={15} /> Copiar clave completa</button></div></div>}
            <div className="vc-pr-fleet-instructions">
              {deviceType === 'windows_bridge' ? <><Monitor size={16} /><span>En Windows: Ajustes → Identidad y emparejamiento → pega la clave completa. En Windows 2.2.1+, si ya guardaste la URL y la llave pública, también puedes ingresar el código corto.</span></> : <><Smartphone size={16} /><span>En Android: Configuración → Emparejar dispositivo → pega la clave completa.</span></>}
            </div>
            <h4 className="vc-pr-fleet-subtitle">Dispositivos de {branches.find((branch) => branch.id === branchId)?.name || 'la sucursal'}</h4>
            <div className="vc-pr-fleet-device-list">
              {devices.map((device) => <article key={device.id} className="vc-pr-fleet-device">
                <span className={`vc-pr-fleet-device-icon ${device.device_type}`} aria-hidden="true">{device.device_type === 'windows_bridge' ? <Monitor size={17} /> : <Smartphone size={17} />}</span>
                <div><strong>{device.display_name}</strong><small>{DEVICE_TYPE_LABELS[device.device_type]} · {device.status === 'active' ? 'Activo' : device.status === 'revoked' ? 'Revocado' : 'Pendiente'}</small><small>Última actividad: {timeLabel(device.last_seen_at)}</small></div>
                {device.status === 'active' && <button type="button" className="vc-pr-fleet-icon-btn is-danger" aria-label={`Revocar ${device.display_name}`} onClick={() => setConfirm({ title: `Revocar ${device.display_name}`, description: 'Este dispositivo dejará de estar autorizado para la sucursal. Para volver a conectarlo se deberá emparejar otra vez.', action: () => revokeDevice(device) })}><Trash2 size={15} /></button>}
              </article>)}
              {!devices.length && <p className="vc-pr-fleet-empty">Aún no hay dispositivos emparejados.</p>}
            </div>
            <h4 className="vc-pr-fleet-subtitle">Códigos de emparejamiento recientes</h4>
            <div className="vc-pr-fleet-code-list">{pairings.slice(0, 8).map((pairing) => <div key={pairing.id}>
              <span>{DEVICE_TYPE_LABELS[pairing.device_type]} · {assets.find((asset) => asset.id === pairing.printer_asset_id)?.name || 'Sucursal'}</span>
              <small>{pairing.consumed_at ? 'Usado' : pairing.revoked_at ? 'Revocado' : new Date(pairing.expires_at).getTime() > Date.now() ? 'Pendiente' : 'Vencido'} · {timeLabel(pairing.created_at)}</small>
              {!pairing.consumed_at && !pairing.revoked_at && new Date(pairing.expires_at).getTime() > Date.now() && <button type="button" onClick={() => void revokePairing(pairing)}>Revocar código</button>}
            </div>)}{!pairings.length && <p className="vc-pr-fleet-empty">No hay códigos activos o recientes.</p>}</div>
            {selectedTarget?.bridge_device_id && <div className="vc-pr-fleet-release"><AlertTriangle size={16} /><span>Para reemplazar el puente de {selectedAsset?.name}, revoca el dispositivo y libera el vínculo con confirmación.</span><button type="button" onClick={() => setConfirm({ title: 'Liberar el puente asignado', description: `Se quitará la asignación entre ${selectedAsset?.name || 'la impresora'} y el puente revocado. La impresora quedará sin control remoto hasta emparejar otra PC.`, action: () => releaseBridge(selectedTarget) })}>Liberar vínculo</button></div>}
          </section>
        </div>
      )}

      {tab === 'programas' && (
        <div className="vc-pr-fleet-grid">
          <section className="vc-pr-fleet-card">
            <div className="vc-pr-fleet-card-title"><Monitor size={19} /><div><h3>Perfiles de programas</h3><p>Configura el RIP o software que se usa con cada impresora.</p></div></div>
            <label className="vc-pr-fleet-select"><span>Impresora</span><select value={selectedPrinterId} onChange={(event) => { setSelectedPrinterId(event.target.value); setProfileForm({ name: '', programKey: '', processName: '', windowTitle: '', executablePath: '' }); }}>
              {assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name} · {asset.asset_code}</option>)}
            </select></label>
            <div className="vc-pr-fleet-profile-list">{profilesForSelectedTarget.map((profile) => <button type="button" key={profile.id} className={profile.id === currentProfile?.id ? 'is-selected' : ''} onClick={() => setSelectedProfileId(profile.id)}>
              <strong>{profile.display_name}</strong><span>{profile.program_key} · {profile.target_process_name || 'Proceso pendiente'}</span><small>{profile.target_executable_path || 'Ruta del programa pendiente de configurar'}</small>
            </button>)}{selectedTarget && !profiles.some((profile) => profile.target_id === selectedTarget.id) && <p className="vc-pr-fleet-empty">Todavía no hay perfiles para esta impresora.</p>}{!assets.length && <p className="vc-pr-fleet-empty">Registra primero una impresora real en Equipos y dispositivos.</p>}</div>
            <form className="vc-pr-fleet-form" onSubmit={createProfile}>
              <h4>Agregar perfil</h4>
              <div className="vc-pr-fleet-form-grid">
                <label><span>Nombre visible *</span><input required maxLength={120} value={profileForm.name} onChange={(event) => setProfileForm({ ...profileForm, name: event.target.value })} placeholder="Ej. RIP de gran formato" /></label>
                <label><span>Clave del programa *</span><input required maxLength={80} value={profileForm.programKey} onChange={(event) => setProfileForm({ ...profileForm, programKey: event.target.value })} placeholder="Ej. rip-principal" /></label>
                <label><span>Proceso .exe</span><input maxLength={260} value={profileForm.processName} onChange={(event) => setProfileForm({ ...profileForm, processName: event.target.value })} placeholder="Pendiente de confirmar" /></label>
                <label><span>Título esperado</span><input maxLength={260} value={profileForm.windowTitle} onChange={(event) => setProfileForm({ ...profileForm, windowTitle: event.target.value })} /></label>
                <label className="is-wide"><span>Ruta del ejecutable en la PC</span><input maxLength={1024} value={profileForm.executablePath} onChange={(event) => setProfileForm({ ...profileForm, executablePath: event.target.value })} placeholder="C:\\Ruta real\\Programa.exe" /></label>
              </div>
              <p className="vc-pr-fleet-note">La ruta se guarda como configuración. El puente Windows debe validarla localmente antes de abrirla.</p>
              <button className="vc-pr-fleet-primary" type="submit" disabled={busy || !canManage || !selectedPrinterId}><Plus size={15} /> Guardar perfil</button>
            </form>
          </section>

          <section className="vc-pr-fleet-card">
            <div className="vc-pr-fleet-card-title"><Plus size={19} /><div><h3>Botones y triggers</h3><p>Asigna acción a Play, pausa u otros botones físicos o de pantalla.</p></div></div>
            <form className="vc-pr-fleet-form" onSubmit={createTrigger}>
              <label><span>Perfil de programa</span><select required value={selectedTriggerProfileId} onChange={(event) => setTriggerForm({ ...triggerForm, profileId: event.target.value })}>
                <option value="">Selecciona perfil</option>{profiles.filter((profile) => profile.target_id === selectedTarget?.id).map((profile) => <option key={profile.id} value={profile.id}>{profile.display_name}</option>)}
              </select></label>
              <div className="vc-pr-fleet-form-grid">
                <label><span>Clave del trigger *</span><input required maxLength={64} value={triggerForm.key} onChange={(event) => setTriggerForm({ ...triggerForm, key: event.target.value })} placeholder="play, pause, extra-1" /></label>
                <label><span>Acción</span><select value={triggerForm.action} onChange={(event) => {
                  const action = event.target.value;
                  setTriggerForm((current) => ({
                    ...current,
                    action,
                    requiresConfirmation: action === 'macro' || action === 'sequence' ? true : current.requiresConfirmation,
                  }));
                }}>{TRIGGER_ACTIONS.map((action) => <option key={action} value={action}>{action}</option>)}</select></label>
              </div>
              <label><span>Datos de la acción (JSON)</span><textarea rows={4} value={triggerForm.payload} onChange={(event) => setTriggerForm({ ...triggerForm, payload: event.target.value })} spellCheck={false} /></label>
              <p className="vc-pr-fleet-note">Para macro o secuencia, usa `{'{"label":"Nombre visible","target":"ID calibrado en el puente"}'}`. El puente solo acepta IDs registrados en ese perfil; clicks, hotkeys y rutas arbitrarias no se ejecutan desde este formulario.</p>
              <label className="vc-pr-fleet-check"><input type="checkbox" checked={triggerForm.requiresConfirmation} onChange={(event) => setTriggerForm({ ...triggerForm, requiresConfirmation: event.target.checked })} /><span>Pedir confirmación antes de ejecutar</span></label>
              <button className="vc-pr-fleet-primary" type="submit" disabled={busy || !canManage || !currentProfile}><Plus size={15} /> Agregar trigger</button>
            </form>
            <h4 className="vc-pr-fleet-subtitle">Bindings activos</h4>
            <div className="vc-pr-fleet-trigger-list">{triggers.filter((trigger) => trigger.target_id === selectedTarget?.id).map((trigger) => <div key={trigger.id}>
              <div><strong>{trigger.trigger_key}</strong><small>{profiles.find((profile) => profile.id === trigger.program_profile_id)?.display_name || 'Perfil'} · {trigger.action_type}{trigger.requires_confirmation ? ' · confirmación requerida' : ''}</small></div><button type="button" className="vc-pr-fleet-small is-danger" onClick={() => void disableTrigger(trigger)} disabled={!canManage}>Desactivar</button>
            </div>)}{!triggers.some((trigger) => trigger.target_id === selectedTarget?.id) && <p className="vc-pr-fleet-empty">Aún no hay botones configurados.</p>}</div>
          </section>
        </div>
      )}

      {tab === 'historial' && (
        <section className="vc-pr-fleet-card">
          <div className="vc-pr-fleet-card-title"><RefreshCw size={18} /><div><h3>Órdenes de control</h3><p>Últimas 80 órdenes de la sucursal, con estado durable y acuse del puente.</p></div></div>
          <div className="vc-pr-fleet-table-wrap"><table><thead><tr><th>Hora</th><th>Impresora</th><th>Origen</th><th>Acción</th><th>Estado</th><th>Acuse</th></tr></thead><tbody>
            {commands.map((command) => <tr key={command.id}><td>{timeLabel(command.created_at)}</td><td>{assets.find((asset) => asset.id === command.printer_asset_id)?.name || command.printer_asset_id.slice(0, 8)}</td><td>{command.source === 'web' ? 'Web' : 'Android'}</td><td>{command.action_key}</td><td><span className={`vc-pr-fleet-pill status-${command.status}`}>{command.status}</span></td><td>{command.error_message || timeLabel(command.acknowledged_at)}</td></tr>)}
            {!commands.length && <tr><td colSpan={6} className="vc-pr-fleet-empty-cell">Todavía no hay órdenes registradas.</td></tr>}
          </tbody></table></div>
        </section>
      )}

      {tab === 'equipos' && pairings.length > 0 && <p className="vc-pr-fleet-footnote">Los códigos consumidos muestran estado y vigencia, nunca el código original ni el hash de emparejamiento.</p>}
      <AlertDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => { if (!open) setConfirm(null); }}
        title={confirm?.title || 'Confirmar acción'}
        description={confirm?.description}
        tone="danger"
        destructive
        confirmLabel="Confirmar"
        cancelLabel="Cancelar"
        onConfirm={async () => { await confirm?.action(); }}
      />
    </div>
  );
}

function PrinterIcon() { return <span className="vc-pr-fleet-printer-icon" aria-hidden="true">▣</span>; }
