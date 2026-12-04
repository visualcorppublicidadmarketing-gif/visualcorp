import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Palette, Plus, Power, Trash2, UserPlus, Users } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';

export interface DesignWorkgroupBranch {
  id: string;
  code: string;
  name: string;
}

export interface DesignWorkgroupAccountOption {
  user_id: string;
  full_name: string;
  email: string;
  profileKeys: string[];
}

interface DesignWorkgroupRow {
  id: string;
  organization_id: string;
  branch_id: string;
  name: string;
  active: boolean;
}

interface DesignWorkgroupMemberRow {
  group_id: string;
  user_id: string;
  member_role: 'advisor' | 'designer';
  organization_id: string;
  branch_id: string;
}

interface DesignWorkgroupsManagerProps {
  organizationId: string;
  branches: DesignWorkgroupBranch[];
  accounts: DesignWorkgroupAccountOption[];
  canManage: boolean;
  onChanged?: () => Promise<void> | void;
}

function formatDesignGroupError(err: any, fallback: string) {
  const raw = String(err?.message || err || '');
  if (raw.includes('design_advisor_routing_idx')) {
    return 'Ese asesor ya pertenece a otro grupo de Diseño en la misma sucursal.';
  }
  if (raw.includes('design_workgroups_organization_id_branch_id_name_key')) {
    return 'Ya existe un grupo de Diseño con ese nombre en esa sucursal.';
  }
  if (raw.includes('row-level security') || err?.code === '42501') {
    return 'No tienes permiso en esta sucursal para administrar grupos de Diseño.';
  }
  return raw || fallback;
}

function roleHintLabel(profileKeys: string[]) {
  if (profileKeys.includes('asesoras') && profileKeys.includes('disenador_grafico')) return 'Asesor / Diseñador';
  if (profileKeys.includes('asesoras')) return 'Asesoras';
  if (profileKeys.includes('disenador_grafico')) return 'Diseñador gráfico';
  return profileKeys[0] || 'Sin perfil diseño/asesor';
}

export function DesignWorkgroupsManager({
  organizationId,
  branches,
  accounts,
  canManage,
  onChanged,
}: DesignWorkgroupsManagerProps) {
  const [groups, setGroups] = useState<DesignWorkgroupRow[]>([]);
  const [members, setMembers] = useState<DesignWorkgroupMemberRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [newName, setNewName] = useState('');
  const [newBranchId, setNewBranchId] = useState('');
  const [draftUserByGroup, setDraftUserByGroup] = useState<Record<string, string>>({});
  const [draftRoleByGroup, setDraftRoleByGroup] = useState<Record<string, 'advisor' | 'designer'>>({});

  useEffect(() => {
    if (!newBranchId && branches.length > 0) {
      setNewBranchId(branches[0].id);
    }
  }, [branches, newBranchId]);

  const loadGroups = useCallback(async () => {
    if (!supabase || !organizationId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [groupsRes, membersRes] = await Promise.all([
        supabase
          .from('design_workgroups')
          .select('id,organization_id,branch_id,name,active')
          .eq('organization_id', organizationId)
          .order('name'),
        supabase
          .from('design_workgroup_members')
          .select('group_id,user_id,member_role,organization_id,branch_id')
          .eq('organization_id', organizationId),
      ]);
      if (groupsRes.error) throw groupsRes.error;
      if (membersRes.error) throw membersRes.error;
      setGroups((groupsRes.data || []) as DesignWorkgroupRow[]);
      setMembers((membersRes.data || []) as DesignWorkgroupMemberRow[]);
    } catch (loadErr: any) {
      setError(formatDesignGroupError(loadErr, 'No se pudieron cargar los grupos de Diseño.'));
    } finally {
      setLoading(false);
    }
  }, [organizationId]);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  const branchMap = useMemo(() => new Map(branches.map((branch) => [branch.id, branch])), [branches]);
  const accountMap = useMemo(() => new Map(accounts.map((account) => [account.user_id, account])), [accounts]);
  const sortedAccounts = useMemo(
    () =>
      [...accounts].sort((a, b) => {
        const aRelevant = a.profileKeys.some((k) => k === 'asesoras' || k === 'disenador_grafico') ? 0 : 1;
        const bRelevant = b.profileKeys.some((k) => k === 'asesoras' || k === 'disenador_grafico') ? 0 : 1;
        if (aRelevant !== bRelevant) return aRelevant - bRelevant;
        return (a.full_name || a.email).localeCompare(b.full_name || b.email, 'es');
      }),
    [accounts],
  );

  const membersByGroupId = useMemo(() => {
    const map = new Map<string, DesignWorkgroupMemberRow[]>();
    for (const row of members) {
      const list = map.get(row.group_id) || [];
      list.push(row);
      map.set(row.group_id, list);
    }
    return map;
  }, [members]);

  const handleCreateGroup = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !canManage || busyKey) return;
    const trimmedName = newName.trim();
    const branchId = newBranchId || branches[0]?.id || '';
    if (!trimmedName || !branchId) {
      setError('Ingresa un nombre y selecciona una sucursal para crear el grupo.');
      return;
    }
    setBusyKey('create');
    setError('');
    setNotice('');
    try {
      const { error: insertError } = await supabase.from('design_workgroups').insert({
        organization_id: organizationId,
        branch_id: branchId,
        name: trimmedName,
        active: true,
      });
      if (insertError) throw insertError;
      setNewName('');
      await loadGroups();
      await onChanged?.();
      setNotice(`Grupo "${trimmedName}" creado. Ya puedes agregar asesoras y diseñadores.`);
    } catch (createErr: any) {
      setError(formatDesignGroupError(createErr, 'No se pudo crear el grupo de Diseño.'));
    } finally {
      setBusyKey('');
    }
  };

  const handleToggleGroup = async (group: DesignWorkgroupRow) => {
    if (!supabase || !canManage || busyKey) return;
    setBusyKey(`toggle:${group.id}`);
    setError('');
    setNotice('');
    try {
      const { error: updateError } = await supabase
        .from('design_workgroups')
        .update({ active: !group.active })
        .eq('id', group.id);
      if (updateError) throw updateError;
      await loadGroups();
      await onChanged?.();
      setNotice(`Grupo "${group.name}" ${group.active ? 'pausado' : 'reactivado'}.`);
    } catch (toggleErr: any) {
      setError(formatDesignGroupError(toggleErr, 'No se pudo cambiar el estado del grupo.'));
    } finally {
      setBusyKey('');
    }
  };

  const handleAddMember = async (group: DesignWorkgroupRow) => {
    if (!supabase || !canManage || busyKey) return;
    const userId = draftUserByGroup[group.id] || sortedAccounts[0]?.user_id || '';
    const memberRole = draftRoleByGroup[group.id] || 'designer';
    if (!userId) {
      setError('Selecciona una cuenta antes de agregarla al grupo.');
      return;
    }
    setBusyKey(`add:${group.id}`);
    setError('');
    setNotice('');
    try {
      const { error: insertError } = await supabase.from('design_workgroup_members').insert({
        group_id: group.id,
        user_id: userId,
        member_role: memberRole,
        organization_id: group.organization_id,
        branch_id: group.branch_id,
      });
      if (insertError) throw insertError;
      await loadGroups();
      await onChanged?.();
      const account = accountMap.get(userId);
      setNotice(
        `${account?.full_name || account?.email || 'Cuenta'} agregada a "${group.name}" como ${
          memberRole === 'advisor' ? 'Asesoría' : 'Diseño'
        }.`,
      );
    } catch (addErr: any) {
      setError(formatDesignGroupError(addErr, 'No se pudo agregar la persona al grupo.'));
    } finally {
      setBusyKey('');
    }
  };

  const handleRemoveMember = async (group: DesignWorkgroupRow, member: DesignWorkgroupMemberRow) => {
    if (!supabase || !canManage || busyKey) return;
    setBusyKey(`remove:${group.id}:${member.user_id}:${member.member_role}`);
    setError('');
    setNotice('');
    try {
      const { error: deleteError } = await supabase
        .from('design_workgroup_members')
        .delete()
        .eq('group_id', group.id)
        .eq('user_id', member.user_id)
        .eq('member_role', member.member_role);
      if (deleteError) throw deleteError;
      await loadGroups();
      await onChanged?.();
      setNotice(`Integrante retirado de "${group.name}".`);
    } catch (removeErr: any) {
      setError(formatDesignGroupError(removeErr, 'No se pudo retirar la persona del grupo.'));
    } finally {
      setBusyKey('');
    }
  };

  return (
    <section className="panel team-design-groups-card" aria-labelledby="team-design-groups-title">
      <header className="team-panel-heading">
        <div>
          <span className="eyebrow">FLUJO ASESOR – DISEÑADOR</span>
          <h2 id="team-design-groups-title">Grupos de Diseño</h2>
          <p>
            Define qué asesoras y diseñadores comparten órdenes en cada sucursal. Para enrutar trabajos, la cuenta debe
            tener el perfil <code>asesoras</code> o <code>disenador_grafico</code>.
          </p>
        </div>
        <span className="team-panel-mark">
          <Palette size={17} />
        </span>
      </header>

      {error && (
        <p className="access-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="team-access-message" role="status">
          {notice}
        </p>
      )}

      {canManage && branches.length > 0 && (
        <form className="team-design-group-form" onSubmit={handleCreateGroup}>
          <label className="team-design-group-field">
            <span>Nombre del grupo</span>
            <input
              type="text"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="Ej. Grupo 1"
              maxLength={100}
              disabled={busyKey === 'create'}
            />
          </label>
          <label className="team-design-group-field">
            <span>Sucursal</span>
            <select
              value={newBranchId}
              onChange={(event) => setNewBranchId(event.target.value)}
              disabled={busyKey === 'create'}
            >
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name} ({branch.code})
                </option>
              ))}
            </select>
          </label>
          <button className="button button-dark" type="submit" disabled={busyKey === 'create' || !newName.trim()}>
            <Plus size={15} />
            {busyKey === 'create' ? 'Creando…' : 'Crear grupo'}
          </button>
        </form>
      )}

      {loading ? (
        <p className="team-access-help">Cargando grupos de Diseño…</p>
      ) : groups.length === 0 ? (
        <div className="team-design-groups-empty">
          <Users size={18} aria-hidden="true" />
          <span>Todavía no hay grupos configurados. Crea Grupo 1 y Grupo 2 cuando tengas las parejas confirmadas.</span>
        </div>
      ) : (
        <div className="team-design-groups-list">
          {groups.map((group) => {
            const branch = branchMap.get(group.branch_id);
            const groupMembers = membersByGroupId.get(group.id) || [];
            const selectedUserId = draftUserByGroup[group.id] || sortedAccounts[0]?.user_id || '';
            const selectedRole = draftRoleByGroup[group.id] || 'designer';
            return (
              <article key={group.id} className={`team-design-group-item${group.active ? '' : ' is-paused'}`}>
                <div className="team-design-group-head">
                  <div>
                    <strong>{group.name}</strong>
                    <div className="team-design-group-meta">
                      <span>{branch ? `${branch.name} (${branch.code})` : 'Sucursal'}</span>
                      <span className={`team-design-group-status${group.active ? ' is-active' : ' is-paused'}`}>
                        {group.active ? 'Activo' : 'Pausado'}
                      </span>
                      <span>
                        {groupMembers.length} {groupMembers.length === 1 ? 'integrante' : 'integrantes'}
                      </span>
                    </div>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      className="button button-outline team-design-group-toggle"
                      disabled={Boolean(busyKey)}
                      onClick={() => void handleToggleGroup(group)}
                    >
                      <Power size={14} />
                      {group.active ? 'Pausar' : 'Activar'}
                    </button>
                  )}
                </div>

                {groupMembers.length > 0 ? (
                  <ul className="team-design-member-list">
                    {groupMembers.map((member) => {
                      const account = accountMap.get(member.user_id);
                      const roleBadge = member.member_role === 'advisor' ? 'Asesoría' : 'Diseño';
                      const expectedKey = member.member_role === 'advisor' ? 'asesoras' : 'disenador_grafico';
                      const hasMatchingProfile = account ? account.profileKeys.includes(expectedKey) : false;
                      return (
                        <li
                          key={`${member.group_id}:${member.user_id}:${member.member_role}`}
                          className="team-design-member-row"
                        >
                          <div className="team-design-member-info">
                            <b>{account?.full_name || account?.email || member.user_id}</b>
                            <small>
                              {roleBadge}
                              {account?.email && account?.full_name ? ` · ${account.email}` : ''}
                              {account && !hasMatchingProfile
                                ? ` · Requiere perfil ${expectedKey === 'asesoras' ? 'Asesoras' : 'Diseñador gráfico'}`
                                : ''}
                            </small>
                          </div>
                          {canManage && (
                            <button
                              type="button"
                              className="button button-outline team-design-member-remove"
                              aria-label={`Quitar a ${account?.full_name || account?.email || 'integrante'} de ${group.name}`}
                              disabled={Boolean(busyKey)}
                              onClick={() => void handleRemoveMember(group, member)}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="team-access-help">Sin integrantes asignados todavía.</p>
                )}

                {canManage && sortedAccounts.length > 0 && (
                  <div className="team-design-member-add">
                    <select
                      aria-label={`Cuenta para agregar a ${group.name}`}
                      value={selectedUserId}
                      onChange={(event) =>
                        setDraftUserByGroup((prev) => ({ ...prev, [group.id]: event.target.value }))
                      }
                      disabled={Boolean(busyKey)}
                    >
                      {sortedAccounts.map((account) => (
                        <option key={account.user_id} value={account.user_id}>
                          {account.full_name || account.email} ({roleHintLabel(account.profileKeys)})
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={`Rol en grupo ${group.name}`}
                      value={selectedRole}
                      onChange={(event) =>
                        setDraftRoleByGroup((prev) => ({
                          ...prev,
                          [group.id]: event.target.value as 'advisor' | 'designer',
                        }))
                      }
                      disabled={Boolean(busyKey)}
                    >
                      <option value="designer">Diseñador</option>
                      <option value="advisor">Asesor</option>
                    </select>
                    <button
                      type="button"
                      className="button button-outline"
                      disabled={Boolean(busyKey)}
                      onClick={() => void handleAddMember(group)}
                    >
                      <UserPlus size={14} />
                      Agregar
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
