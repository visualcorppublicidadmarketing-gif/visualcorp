-- Completa únicamente productos publicados con proceso explícito y sin ruta previa.
-- Conserva rutas existentes y no modifica órdenes de trabajo abiertas.
with templates(code, name, fields, steps) as (
  values ('dtf_textile', 'Estampado DTF textil', array['material']::text[], '[{"key":"intake","area":"ASE","title":"Confirmar ficha y especificaciones","depends_on":[],"requirements":{"before_start":[],"before_complete":["intake_complete"]}},{"key":"design","area":"DIS","title":"Preparar arte final","depends_on":["intake"],"requirements":{"before_start":[],"before_complete":[]}},{"key":"print","area":"IMP","title":"Imprimir y preparar película DTF","depends_on":["design"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}},{"key":"transfer","area":"TAL","title":"Transferir al textil y revisar acabado","depends_on":["print"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}}]'::jsonb),
    ('rigid_vinyl', 'Vinil aplicado en sustrato rígido', array['width_cm','height_cm','material']::text[], '[{"key":"intake","area":"ASE","title":"Confirmar ficha y especificaciones","depends_on":[],"requirements":{"before_start":[],"before_complete":["intake_complete"]}},{"key":"design","area":"DIS","title":"Preparar arte final","depends_on":["intake"],"requirements":{"before_start":[],"before_complete":[]}},{"key":"print","area":"IMP","title":"Imprimir vinil y aplicar acabado indicado","depends_on":["design"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}},{"key":"mount","area":"TAL","title":"Aplicar vinil al sustrato y revisar","depends_on":["print"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}}]'::jsonb),
    ('print_bind', 'Impresión con encuadernación', array[]::text[], '[{"key":"intake","area":"ASE","title":"Confirmar ficha y especificaciones","depends_on":[],"requirements":{"before_start":[],"before_complete":["intake_complete"]}},{"key":"design","area":"DIS","title":"Preparar arte final","depends_on":["intake"],"requirements":{"before_start":[],"before_complete":[]}},{"key":"print","area":"IMP","title":"Imprimir y refilar","depends_on":["design"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}},{"key":"bind","area":"TAL","title":"Encuadernar y revisar acabado","depends_on":["print"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}}]'::jsonb)
)
insert into public.production_workflow_templates (organization_id, code, name, required_fields, steps, active)
select o.id, t.code, t.name, t.fields, t.steps, true
from public.organizations o cross join templates t
where o.slug = 'visual-corp'
on conflict (organization_id, code) do nothing;

with assignments(sku, expected_name, workflow_code) as (
  values ('SV103', 'Almohada blanca sublimada', 'sublimation'),
    ('SV019', 'Alucobond 3 mm interiores + vinil (m²)', 'rigid_vinyl'),
    ('SV021', 'Alucobond 4 mm exteriores + vinil (m²)', 'rigid_vinyl'),
    ('SV195', 'Brief de marca con diseños originales', 'design_only'),
    ('SV180', 'Calendario A3 personalizado con santoral', 'printing_press'),
    ('SV178', 'Calendario de cartulina couché · 21 × 43,5 cm, 350 g', 'printing_press'),
    ('SV179', 'Calendario de cartulina couché · 31 × 43,5 cm, 350 g', 'printing_press'),
    ('SV183', 'Calendario de escritorio 21 × 15 × 6 cm · 12 hojas, doble anillo', 'print_bind'),
    ('SV181', 'Calendario de escritorio 21 × 15 × 6 cm · full color', 'printing_press'),
    ('SV182', 'Calendario de escritorio 21 × 18 × 6 cm · full color', 'printing_press'),
    ('SV073', 'Camiseta con sublimación A4', 'sublimation'),
    ('SV063', 'Camiseta con sublimación total A3', 'sublimation'),
    ('PF009', 'Camiseta de algodón DTF A3 · S a XL', 'dtf_textile'),
    ('SV083', 'Camiseta DTF A3 full color', 'dtf_textile'),
    ('SV093', 'Camiseta DTF A4 full color', 'dtf_textile'),
    ('SV013', 'Cintra PVC 1 mm + vinil (m²)', 'rigid_vinyl'),
    ('SV010', 'Cintra PVC 2 mm + vinil (m²)', 'rigid_vinyl'),
    ('SV004', 'Cintra PVC 3 mm + vinil (m²)', 'rigid_vinyl'),
    ('SV007', 'Cintra PVC 3 mm + vinil laminado (m²)', 'rigid_vinyl'),
    ('SV001', 'Cintra PVC 6 mm + vinil (m²)', 'rigid_vinyl'),
    ('SV052', 'Cordón liso para credencial', 'none'),
    ('SV219', 'Creación de logos', 'design_only'),
    ('SV175', 'Díptico A4 29 × 21 · couché 115 g, 2 caras', 'printing_press'),
    ('PF016', 'Díptico A4 de papel couché 115 g · 2 caras', 'printing_press'),
    ('SV194', 'Diseño de logotipo avanzado · 3 propuestas', 'design_only'),
    ('SV193', 'Diseño de logotipo básico · 2 propuestas', 'design_only'),
    ('SV206', 'Gorra de gabardina con DTF frontal', 'dtf_textile'),
    ('SV205', 'Gorra de malla con DTF · frente blanco o normal', 'dtf_textile'),
    ('PF006', 'Gorra de malla con estampado DTF', 'dtf_textile'),
    ('SV024', 'Lápida de acrílico 3 mm + foto en relieve (m²)', 'custom_acrylic_memento'),
    ('SV033', 'Lienzo impreso · alto 120 cm', 'print'),
    ('SV137', 'Lona brillante para campaña · 1 a 50 m²', 'print'),
    ('SV138', 'Lona brillante para campaña · 100 m²', 'print'),
    ('SV141', 'Lona brillante para campaña · 1000 m²', 'print'),
    ('SV139', 'Lona brillante para campaña · 200 m²', 'print'),
    ('SV140', 'Lona brillante para campaña · 500 m²', 'print'),
    ('SV142', 'Lona brillante para campaña · 5000 m²', 'print'),
    ('SV014', 'Lona translúcida / Panaflex 13 oz', 'print'),
    ('SV187', 'Ojal grande · por unidad', 'none'),
    ('SV188', 'Ojal pequeño · por unidad', 'none'),
    ('SV017', 'Plancha galvanizada 0,70 mm + vinil full color', 'rigid_vinyl'),
    ('SV045', 'Portacredencial estándar para brazo', 'none'),
    ('SV168', 'Tarjeta de presentación · couché brillante de 350 g, 2 caras', 'printing_press'),
    ('SV170', 'Tarjeta de presentación · couché con UV selectivo de 350 g, 1 cara', 'printing_press'),
    ('SV169', 'Tarjeta de presentación · couché mate de 350 g, 2 caras', 'printing_press'),
    ('PF004', 'Tarjeta de presentación en couché brillante de 350 g, ambas caras', 'printing_press'),
    ('PF008', 'Tarjeta de presentación en couché mate de 350 g, ambas caras', 'printing_press'),
    ('PF010', 'Tomatodo blanco de aluminio sublimado · 500 ml', 'sublimation'),
    ('SV176', 'Tríptico 20 × 21 · couché 115 g, 2 caras', 'printing_press'),
    ('SV177', 'Tríptico 29 × 21 · couché 115 g, 2 caras', 'printing_press'),
    ('PF017', 'Tríptico de papel couché 115 g · 29 × 21 cm', 'printing_press'),
    ('SV189', 'Tubo de cortina dorado para guindola · 1/2″', 'none'),
    ('SV191', 'Tubo de cortina dorado para guindola · 1″ bajo pedido', 'none'),
    ('SV190', 'Tubo de cortina dorado para guindola · 3/4″', 'none'),
    ('SV192', 'Tubo de hierro para guindola · metro lineal', 'none'),
    ('SV029', 'Vinil para piso impreso · Floor Graphic', 'print'),
    ('SV172', 'Volante A5 · couché 115 g, 1 cara', 'printing_press'),
    ('SV171', 'Volante A5 · couché 115 g, 2 caras', 'printing_press'),
    ('PF011', 'Volante A5 en papel couché 115 g, solo tiro', 'printing_press'),
    ('PF014', 'Volante A5 en papel couché 115 g, tiro y retiro', 'printing_press'),
    ('SV173', 'Volante A6 · couché 115 g, 1 cara', 'printing_press'),
    ('SV174', 'Volante A6 · couché 115 g, 2 caras', 'printing_press')
)
insert into public.catalog_product_workflow_routes (organization_id, catalog_product_id, workflow_code, active)
select p.organization_id, p.id, a.workflow_code, true
from assignments a
join public.catalog_products p on p.sku = a.sku and p.name = a.expected_name
join public.organizations o on o.id = p.organization_id and o.slug = 'visual-corp'
join public.production_workflow_templates t on t.organization_id = p.organization_id and t.code = a.workflow_code and t.active
where coalesce(p.is_published, true)
  and not exists (
    select 1 from public.catalog_product_workflow_routes r
    where r.organization_id = p.organization_id and r.catalog_product_id = p.id
  )
on conflict (organization_id, catalog_product_id) do nothing;
