import type { BranchScope } from '../auth/AuthProvider';

export type ProductCartHandoffLine = {
  productId: string;
  sku: string;
  quantity: number;
  widthCm?: number;
  heightCm?: number;
  total: number;
};

export function productCartScope(
  organizationId: string | null,
  userId: string | undefined,
  branches: BranchScope[],
) {
  if (!organizationId || !userId) return '';
  const grants = branches
    .map((branch) =>
      JSON.stringify([
        branch.branch_id,
        branch.role,
        branch.profile_key,
        branch.permissions.quotes?.view,
        branch.permissions.quotes?.edit,
      ]),
    )
    .sort();
  return JSON.stringify([organizationId, userId, grants]);
}

const keyFor = (scope: string, token: string) =>
  'visualcorp:products-quote-handoff:v1:' + scope + ':' + token;
const TTL_MS = 15 * 60 * 1000;
function validLine(line: any): line is ProductCartHandoffLine {
  return (
    typeof line?.productId === 'string' &&
    Boolean(line.productId) &&
    typeof line.sku === 'string' &&
    Boolean(line.sku) &&
    Number.isSafeInteger(line.quantity) &&
    line.quantity > 0 &&
    Number.isFinite(line.total) &&
    line.total > 0 &&
    ((line.widthCm === undefined && line.heightCm === undefined) ||
      (Number.isFinite(line.widthCm) &&
        line.widthCm > 0 &&
        Number.isFinite(line.heightCm) &&
        line.heightCm > 0))
  );
}
export function saveProductCartHandoff(
  scope: string,
  lines: ProductCartHandoffLine[],
) {
  if (!scope || !lines.length || lines.length > 40 || !lines.every(validLine))
    return null;
  const token = crypto.randomUUID();
  try {
    sessionStorage.setItem(
      keyFor(scope, token),
      JSON.stringify({ lines, createdAt: Date.now() }),
    );
    return token;
  } catch {
    return null;
  }
}
export function readProductCartHandoff(
  scope: string,
  token: string,
): ProductCartHandoffLine[] | null {
  if (!scope || !/^[a-f0-9-]{36}$/i.test(token)) return null;
  try {
    const parsed = JSON.parse(
      sessionStorage.getItem(keyFor(scope, token)) || 'null',
    );
    const age = Date.now() - Number(parsed?.createdAt);
    return age >= 0 &&
      age <= TTL_MS &&
      Array.isArray(parsed?.lines) &&
      parsed.lines.length > 0 &&
      parsed.lines.length <= 40 &&
      parsed.lines.every(validLine)
      ? parsed.lines
      : null;
  } catch {
    return null;
  }
}
export function clearProductCartHandoff(scope: string, token: string) {
  try {
    sessionStorage.removeItem(keyFor(scope, token));
  } catch {
    /* Token expires. */
  }
}
