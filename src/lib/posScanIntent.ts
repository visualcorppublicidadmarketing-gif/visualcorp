export type POSScanCandidate = {
  productId: string;
  branchId: string;
  variantId?: string;
  canQuickAdd: boolean;
};

export type POSScanIntent =
  | { kind: 'add'; productId: string; variantId?: string }
  | { kind: 'review'; productId?: string }
  | { kind: 'unmatched' };

export function resolvePOSScanIntent(input: {
  enabled: boolean;
  branchId: string;
  candidates: readonly POSScanCandidate[];
}): POSScanIntent {
  const inBranch = input.candidates.filter((candidate) => candidate.branchId === input.branchId);
  if (!inBranch.length) return { kind: 'unmatched' };
  if (!input.enabled) {
    return { kind: 'review', productId: inBranch[0].productId };
  }
  if (inBranch.length > 1) {
    return { kind: 'review' };
  }
  const single = inBranch[0];
  if (!single.canQuickAdd) {
    return { kind: 'review', productId: single.productId };
  }
  return single.variantId
    ? { kind: 'add', productId: single.productId, variantId: single.variantId }
    : { kind: 'add', productId: single.productId };
}
