import { recommendProductionRoute } from './productionRouteRules';

export type ProductWorkflowRoute = {
  catalog_product_id: string;
  workflow_code: string;
  active?: boolean;
};

export type FamilyWorkflowRouteRule = {
  id?: string;
  family_name: string;
  workflow_code: string;
  active?: boolean;
};

export type ProductWorkflowProduct = {
  id: string;
  name?: string | null;
  description?: string | null;
  sku?: string | null;
  family?: string | null;
  category?: string | null;
  mode?: string | null;
  calc_type?: string | null;
};

export type FamilyWorkflowSuggestion = {
  family: string;
  workflow_code: string;
  assigned_count: number;
  matching_count: number;
  confidence: number;
};

export type ProductWorkflowRecommendation = {
  workflow_code: string;
  source: 'product' | 'family';
  ruleType?: 'explicit_product' | 'explicit_family' | 'inferred_family';
  evidence?: FamilyWorkflowSuggestion;
};

export type ProductAutoSuggestion = {
  productId: string;
  workflow_code: string;
  reason: string;
};

const normalizeText = (value: unknown) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
    .trim();

export const productFamilyOf = (product: ProductWorkflowProduct) =>
  String(product.family || product.category || 'General').trim() || 'General';

/**
 * Derive a conservative, reviewable family default from existing explicit
 * product routes. These suggestions never write data on their own.
 */
export function buildFamilyWorkflowSuggestions(
  products: ProductWorkflowProduct[],
  routes: ProductWorkflowRoute[],
  options: { minExamples?: number; minConfidence?: number; activeWorkflowCodes?: ReadonlySet<string> } = {},
): Map<string, FamilyWorkflowSuggestion> {
  const minExamples = options.minExamples ?? 3;
  const minConfidence = options.minConfidence ?? 0.8;
  const activeRoutes = new Map(
    routes
      .filter((route) => route.active !== false)
      .map((route) => [route.catalog_product_id, route.workflow_code]),
  );
  const familyProducts = new Map<string, ProductWorkflowProduct[]>();
  for (const product of products) {
    const family = productFamilyOf(product);
    const group = familyProducts.get(family) ?? [];
    group.push(product);
    familyProducts.set(family, group);
  }

  const suggestions = new Map<string, FamilyWorkflowSuggestion>();
  for (const [family, members] of familyProducts) {
    const counts = new Map<string, number>();
    let assignedCount = 0;
    for (const product of members) {
      const code = activeRoutes.get(product.id);
      if (!code || code === 'review' || (options.activeWorkflowCodes && !options.activeWorkflowCodes.has(code))) continue;
      assignedCount += 1;
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    if (assignedCount < minExamples) continue;

    let dominantCode = '';
    let matchingCount = 0;
    for (const [code, count] of counts) {
      if (count > matchingCount) {
        dominantCode = code;
        matchingCount = count;
      }
    }
    const confidence = matchingCount / assignedCount;
    const consistentFamily = matchingCount === assignedCount && members.every((product) => {
      const explicit = activeRoutes.get(product.id);
      return explicit
        ? explicit === dominantCode
        : recommendProductionRoute(product, options.activeWorkflowCodes)?.workflow_code === dominantCode;
    });
    if (dominantCode && confidence >= minConfidence && consistentFamily) {
      suggestions.set(family, {
        family,
        workflow_code: dominantCode,
        assigned_count: assignedCount,
        matching_count: matchingCount,
        confidence,
      });
    }
  }
  return suggestions;
}

export function buildProductWorkflowRecommendations(
  products: ProductWorkflowProduct[],
  routes: ProductWorkflowRoute[],
  options: {
    minExamples?: number;
    minConfidence?: number;
    activeWorkflowCodes?: ReadonlySet<string>;
    familyRules?: FamilyWorkflowRouteRule[];
  } = {},
): Map<string, ProductWorkflowRecommendation> {
  const activeCodes = options.activeWorkflowCodes;
  const activeRoutes = new Map(
    routes
      .filter((route) => route.active !== false && (!activeCodes || activeCodes.has(route.workflow_code)))
      .map((route) => [route.catalog_product_id, route.workflow_code]),
  );
  const explicitFamilyMap = new Map(
    (options.familyRules || [])
      .filter((rule) => rule.active !== false && (!activeCodes || activeCodes.has(rule.workflow_code)))
      .map((rule) => [normalizeText(rule.family_name), rule.workflow_code]),
  );
  const recommendations = new Map<string, ProductWorkflowRecommendation>();

  for (const product of products) {
    const explicitCode = activeRoutes.get(product.id);
    if (explicitCode) {
      recommendations.set(product.id, {
        workflow_code: explicitCode,
        source: 'product',
        ruleType: 'explicit_product',
      });
      continue;
    }

    const family = productFamilyOf(product);
    const familyRuleCode = explicitFamilyMap.get(normalizeText(family));
    if (familyRuleCode) {
      recommendations.set(product.id, {
        workflow_code: familyRuleCode,
        source: 'family',
        ruleType: 'explicit_family',
      });
      continue;
    }

    // Historical similarity is a suggestion for the route editor only.
    // POS and quotations use explicit product or family rules.
  }
  return recommendations;
}

export function suggestWorkflowForProduct(
  product: ProductWorkflowProduct,
  activeWorkflowCodes?: ReadonlySet<string>,
): ProductAutoSuggestion | null {
  return recommendProductionRoute(product, activeWorkflowCodes);
}

export function buildAutoClassificationPlan(
  products: ProductWorkflowProduct[],
  assignedProductIds: ReadonlySet<string>,
  activeWorkflowCodes?: ReadonlySet<string>,
  options: { includeAssigned?: boolean } = {},
): ProductAutoSuggestion[] {
  const plan: ProductAutoSuggestion[] = [];
  for (const product of products) {
    if (!options.includeAssigned && assignedProductIds.has(product.id)) continue;
    const suggestion = suggestWorkflowForProduct(product, activeWorkflowCodes);
    if (suggestion) plan.push(suggestion);
  }
  return plan;
}
