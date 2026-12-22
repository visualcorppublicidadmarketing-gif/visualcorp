-- Procesos identificados en las descripciones del catálogo de Visual Corp.
-- Conserva rutas explícitas existentes y órdenes abiertas.
with templates(code, name, fields, steps) as (values
  ('display_graphic', 'Exhibidor con gráfica', array[]::text[], '[{"key":"intake","area":"ASE","title":"Confirmar ficha y especificaciones","depends_on":[],"requirements":{"before_start":[],"before_complete":["intake_complete"]}},{"key":"design","area":"DIS","title":"Preparar arte final","depends_on":["intake"],"requirements":{"before_start":[],"before_complete":[]}},{"key":"print","area":"IMP","title":"Imprimir gráfica en soporte indicado","depends_on":["design"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}},{"key":"workshop","area":"TAL","title":"Montar gráfica en estructura y revisar","depends_on":["print"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}}]'::jsonb),
  ('pvc_credential', 'Credencial PVC impresa', array[]::text[], '[{"key":"intake","area":"ASE","title":"Confirmar ficha y especificaciones","depends_on":[],"requirements":{"before_start":[],"before_complete":["intake_complete"]}},{"key":"design","area":"DIS","title":"Preparar arte final","depends_on":["intake"],"requirements":{"before_start":[],"before_complete":[]}},{"key":"print","area":"IMP","title":"Imprimir credenciales según caras indicadas","depends_on":["design"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}},{"key":"workshop","area":"TAL","title":"Verificar datos y preparar accesorios incluidos","depends_on":["print"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}}]'::jsonb),
  ('embroidered_textile', 'Bordado textil', array['material']::text[], '[{"key":"intake","area":"ASE","title":"Confirmar ficha y especificaciones","depends_on":[],"requirements":{"before_start":[],"before_complete":["intake_complete"]}},{"key":"design","area":"DIS","title":"Preparar y digitalizar diseño para bordado","depends_on":["intake"],"requirements":{"before_start":[],"before_complete":[]}},{"key":"workshop","area":"TAL","title":"Coordinar bordado y revisar ubicación y acabado","depends_on":["design"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}}]'::jsonb),
  ('laminated_labels', 'Etiquetas de vinil laminadas', array['width_cm','height_cm']::text[], '[{"key":"intake","area":"ASE","title":"Confirmar ficha y especificaciones","depends_on":[],"requirements":{"before_start":[],"before_complete":["intake_complete"]}},{"key":"design","area":"DIS","title":"Preparar arte final","depends_on":["intake"],"requirements":{"before_start":[],"before_complete":[]}},{"key":"print","area":"IMP","title":"Imprimir y laminar antes del corte","depends_on":["design"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}},{"key":"troquelado","area":"TRO","title":"Troquelar etiquetas y revisar","depends_on":["print"],"requirements":{"before_start":["deposit_paid","artwork_approved"],"before_complete":[]}}]'::jsonb)
)
insert into public.production_workflow_templates (organization_id, code, name, required_fields, steps, active)
select o.id, t.code, t.name, t.fields, t.steps, true
from public.organizations o cross join templates t
where o.slug = 'visual-corp'
on conflict (organization_id, code) do nothing;

with assignments(sku, expected_name, workflow_code) as (values
  ('PI001', 'Roll up 80 × 200 + lona premium', 'display_graphic'),
  ('PI002', 'Banner X 60 × 160 + lona premium', 'display_graphic'),
  ('PI003', 'Banner X 60 × 160 + lona económica', 'display_graphic'),
  ('PI004', 'Roll up 80 × 200 cm + lona económica', 'display_graphic'),
  ('PI005', 'Roll up 120 × 200 cm + lona premium', 'display_graphic'),
  ('PI006', 'Roll up 200 × 200 cm + lona premium', 'display_graphic'),
  ('PI007', 'Stand publicitario 80 × 180 + vinil', 'display_graphic'),
  ('PI008', 'Pop up 300 × 230 (acordeón + lona mate + velcro)', 'display_graphic'),
  ('PI009', 'Pop up 230 × 230 (acordeón + lona mate + velcro)', 'display_graphic'),
  ('SV042', 'Portabanner en A de doble cara', 'display_graphic'),
  ('SV044', 'Banner araña de tensión', 'display_graphic'),
  ('SV053', 'Roll up · banner retráctil', 'display_graphic'),
  ('SV023', 'Credencial de PVC · 1 cara + portacredencial y clip', 'pvc_credential'),
  ('SV034', 'Credencial de PVC · 2 caras + portacredencial y clip', 'pvc_credential'),
  ('SV035', 'Credencial de PVC · 1 cara + portacredencial y cordón', 'pvc_credential'),
  ('SV036', 'Credencial de PVC · 2 caras + portacredencial y cordón', 'pvc_credential'),
  ('SV037', 'Credencial de PVC · 1 cara + portacredencial estándar para brazo', 'pvc_credential'),
  ('SV038', 'Credencial de PVC · 1 cara + portacredencial reflectivo para brazo', 'pvc_credential'),
  ('SV039', 'Credencial de PVC · 1 cara + cordón', 'pvc_credential'),
  ('SV040', 'Credencial de PVC · 2 caras + cordón', 'pvc_credential'),
  ('SV041', 'Credencial de PVC · 1 cara', 'pvc_credential'),
  ('SV043', 'Credencial de PVC · 2 caras', 'pvc_credential'),
  ('PF013', 'Polo con cuello, bolsillo y bordado · S a XL', 'embroidered_textile'),
  ('SV127', 'Camiseta polo bordada', 'embroidered_textile'),
  ('SV207', 'Gorra de gabardina con bordado frontal', 'embroidered_textile'),
  ('SV221', 'Etiquetas en vinil — plancha (90 × 90 cm)', 'troquelado'),
  ('SV222', 'Etiquetas en vinil — media plancha (90 × 45 cm)', 'troquelado'),
  ('SV223', 'Etiquetas en vinil + laminación — plancha (90 × 90 cm)', 'laminated_labels'),
  ('SV224', 'Etiquetas en vinil + laminación — media plancha (90 × 45 cm)', 'laminated_labels')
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
