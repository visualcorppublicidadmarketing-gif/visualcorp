export function detectShiftCoverageGaps(
  requiredSlots: ReadonlyArray<{ area: string; day: string; shift: string; minHeadcount: number }>,
  assignedShifts: ReadonlyArray<{ area: string; day: string; shift: string; staffId: string }>,
): Array<{ area: string; day: string; shift: string; required: number; assigned: number; missing: number }> {
  const gaps = [];
  for (const slot of requiredSlots) {
    const uniqueStaff = new Set(
      assignedShifts
        .filter((s) => s.area === slot.area && s.day === slot.day && s.shift === slot.shift)
        .map((s) => s.staffId),
    );
    const assigned = uniqueStaff.size;
    if (assigned < slot.minHeadcount) {
      gaps.push({
        area: slot.area,
        day: slot.day,
        shift: slot.shift,
        required: slot.minHeadcount,
        assigned,
        missing: slot.minHeadcount - assigned,
      });
    }
  }
  return gaps;
}

export function detectResourceScheduleConflicts(
  bookings: ReadonlyArray<{ id: string; resourceId: string; startIso: string; endIso: string }>,
): Array<{ resourceId: string; firstBookingId: string; secondBookingId: string }> {
  const conflicts: Array<{ resourceId: string; firstBookingId: string; secondBookingId: string }> = [];
  const byResource = new Map<string, Array<{ id: string; start: number; end: number }>>();

  for (const booking of bookings) {
    const start = Date.parse(booking.startIso);
    const end = Date.parse(booking.endIso);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const list = byResource.get(booking.resourceId) || [];
    list.push({ id: booking.id, start, end });
    byResource.set(booking.resourceId, list);
  }

  for (const [resourceId, list] of byResource.entries()) {
    list.sort((a, b) => a.start - b.start);
    for (let i = 0; i < list.length - 1; i++) {
      if (list[i + 1].start < list[i].end) {
        conflicts.push({
          resourceId,
          firstBookingId: list[i].id,
          secondBookingId: list[i + 1].id,
        });
      }
    }
  }

  return conflicts;
}

export function evaluateRoleTrainingMatrix(
  members: ReadonlyArray<{ id: string; name: string; role: string; completedSkills: readonly string[] }>,
  requiredSkillsByRole: Record<string, readonly string[]>,
): Array<{ memberId: string; name: string; role: string; completionPct: number; pendingSkills: string[] }> {
  return members.map((member) => {
    const required = requiredSkillsByRole[member.role] || [];
    const done = new Set(member.completedSkills.map((s) => s.toLowerCase()));
    const pendingSkills = required.filter((skill) => !done.has(skill.toLowerCase()));
    const completionPct = required.length > 0
      ? Math.round(((required.length - pendingSkills.length) / required.length) * 100)
      : 100;
    return { memberId: member.id, name: member.name, role: member.role, completionPct, pendingSkills };
  });
}

export function suggestWorkloadRebalance(
  areas: ReadonlyArray<{ area: string; loadPct: number }>,
): Array<{ fromArea: string; toArea: string; suggestedTransferPct: number }> {
  const overloaded = areas.filter((a) => a.loadPct > 85).sort((a, b) => b.loadPct - a.loadPct);
  const available = areas.filter((a) => a.loadPct < 65).sort((a, b) => a.loadPct - b.loadPct);
  const suggestions: Array<{ fromArea: string; toArea: string; suggestedTransferPct: number }> = [];

  for (let i = 0; i < Math.min(overloaded.length, available.length); i++) {
    const excess = overloaded[i].loadPct - 80;
    const headroom = 70 - available[i].loadPct;
    const transfer = Math.round(Math.min(excess, headroom));
    if (transfer > 0) {
      suggestions.push({
        fromArea: overloaded[i].area,
        toArea: available[i].area,
        suggestedTransferPct: transfer,
      });
    }
  }
  return suggestions;
}
