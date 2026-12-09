-- Cover the composite foreign keys used by branch routing and group membership.
begin;

create index if not exists design_workgroups_branch_org_idx
  on public.design_workgroups (branch_id, organization_id);

create index if not exists design_workgroup_members_group_org_branch_idx
  on public.design_workgroup_members (group_id, organization_id, branch_id);

commit;
