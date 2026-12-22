-- Procesos explícitos adicionales del catálogo publicado.
with templates(code, name, fields, steps) as (values
  ('lightbox_graphic', 'Caja de luz con gráfica', array['width_cm','height_cm']::text[], '[{"key":"intake","area":"ASE","title":"Confirmar ficha y especificaciones","depends_on":[],"requirements":{"before_start":[],"before_complete":["intake_complete"]}},{"key":"design","area":"DIS","title":"Preparar arte final","depends_on":["intake"],"requirements":{"before_start":[],"before_complete":[]}},{"key":"print","area":"IMP","title":"Preparar gráfica translúcida","depends_on":["design"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}},{"key":"workshop","area":"TAL","title":"Coordinar montaje y verificar iluminación","depends_on":["print"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}}]'::jsonb),
  ('cnc_display', 'Corpóreo impreso con corte CNC', array['width_cm','height_cm','material']::text[], '[{"key":"intake","area":"ASE","title":"Confirmar ficha y especificaciones","depends_on":[],"requirements":{"before_start":[],"before_complete":["intake_complete"]}},{"key":"design","area":"DIS","title":"Preparar arte final","depends_on":["intake"],"requirements":{"before_start":[],"before_complete":[]}},{"key":"print","area":"IMP","title":"Preparar gráfica a color","depends_on":["design"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}},{"key":"workshop","area":"TAL","title":"Coordinar corte CNC, montaje y revisión","depends_on":["print"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}}]'::jsonb),
  ('cut_vinyl_apply', 'Aplicación de vinil troquelado', array['material']::text[], '[{"key":"intake","area":"ASE","title":"Confirmar ficha y especificaciones","depends_on":[],"requirements":{"before_start":[],"before_complete":["intake_complete"]}},{"key":"design","area":"DIS","title":"Preparar arte final","depends_on":["intake"],"requirements":{"before_start":[],"before_complete":[]}},{"key":"troquelado","area":"TRO","title":"Cortar diseño en vinil","depends_on":["design"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}},{"key":"workshop","area":"TAL","title":"Aplicar vinil al objeto y revisar","depends_on":["troquelado"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}}]'::jsonb)
)
insert into public.production_workflow_templates (organization_id, code, name, required_fields, steps, active)
select o.id, t.code, t.name, t.fields, t.steps, true
from public.organizations o cross join templates t
where o.slug = 'visual-corp'
on conflict (organization_id, code) do nothing;

with assignments(sku, expected_name, workflow_code) as (values
  ('SV048', 'Letreros luminosos · caja de luz LED', 'lightbox_graphic'),
  ('PI012', 'Menudero acrílico backlight · 40 × 60, 1 cara', 'lightbox_graphic'),
  ('SV050', 'Corpóreos publicitarios', 'cnc_display'),
  ('SV201', 'Jarro metalizado para vinil troquelado', 'cut_vinyl_apply'),
  ('SV031', 'Papel fotográfico (alto 120 cm)', 'print')
)
insert into public.catalog_product_workflow_routes (organization_id, catalog_product_id, workflow_code, active)
select p.organization_id, p.id, a.workflow_code, true
from assignments a
join public.catalog_products p on p.sku = a.sku and p.name = a.expected_name
join public.organizations o on o.id = p.organization_id and o.slug = 'visual-corp'
join public.production_workflow_templates t on t.organization_id = p.organization_id and t.code = a.workflow_code and t.active
where p.is_published and not exists (
  select 1 from public.catalog_product_workflow_routes r
  where r.organization_id = p.organization_id and r.catalog_product_id = p.id
)
on conflict (organization_id, catalog_product_id) do nothing;
