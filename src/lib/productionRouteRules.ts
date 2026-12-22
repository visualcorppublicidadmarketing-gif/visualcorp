type RouteProduct = { id: string; name?: string | null; family?: string | null; category?: string | null };

const normalize = (value: unknown) => String(value || '').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// Only recommend a route when the product identifies its process.
// Material, price scale and broad categories alone cannot determine production.
export function recommendProductionRoute(product: RouteProduct, activeCodes?: ReadonlySet<string>) {
  const name = normalize(product.name);
  const family = normalize(product.family || product.category);
  const rules: Array<[boolean, string, string]> = [
    [/^(creacion de logos|diseno de logotipo|brief de marca)/.test(name), 'design_only', 'Servicio de identidad gráfica'],
    [/^(ojal(es)?\b|tubo de (cortina|hierro)\b|cordon liso\b|portacredencial estandar para brazo\b)/.test(name), 'none', 'Accesorio de entrega directa'],
    [/lapida.*acrilico.*foto/.test(name), 'custom_acrylic_memento', 'Acrílico con fotografía en relieve'],
    [/\bdtf\b/.test(name) && /^(camiseta|gorra|body|polo|sudadera)\b/.test(name), 'dtf_textile', 'Estampado DTF sobre textil'],
    [/^(cintra|alucobond|plancha galvanizada)\b.*\+\s*vinil/.test(name), 'rigid_vinyl', 'Vinil aplicado sobre sustrato rígido'],
    [/^calendario.*(anillo|anillado|espiral)/.test(name), 'print_bind', 'Calendario con encuadernación explícita'],
    [/^(tarjeta de presentacion|volante|diptico|triptico|calendario)\b/.test(name) && /^(precios imprenta|imprenta)$/.test(family), 'printing_press', 'Papelería de imprenta'],
    [/\bsublimad[oa]s?\b|\bpara sublimacion\b|\bcon sublimacion\b/.test(name), 'sublimation', 'Sublimación indicada en el producto'],
    [/^lona\b.*(impresa|campana|estandar|premium|translucida)/.test(name) || /^(lienzo|vinil)\b.*\bimpres[oa]\b/.test(name), 'print', 'Impresión indicada o lona de campaña'],
    [/^(rotulo estandar|letrero luminoso)\b.*(caja de hierro|lona premium)/.test(name), 'sign', 'Rótulo fabricado con estructura o lona'],
    [/\b(corte laser|grabado laser)\b/.test(name), 'laser', 'Proceso láser indicado en el producto'],
  ];
  const match = rules.find(([matches]) => matches);
  if (!match || (activeCodes && !activeCodes.has(match[1]))) return null;
  return { productId: product.id, workflow_code: match[1], reason: match[2] };
}
