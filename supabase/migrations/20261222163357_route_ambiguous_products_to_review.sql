-- Evita que la inferencia histórica del POS asigne procesos a productos ambiguos.
-- La ruta revisión envía estos productos a Asesoría para definir el proceso.
with pending(sku, expected_name) as (
  values ('PF012', 'Pin publicitario redondo · 58 mm'),
    ('PF015', 'Cuaderno personalizado A5 de pasta dura'),
    ('SV015', 'Foamboard PVC 5 mm (m²)'),
    ('SV028', 'Backlight translúcido para caja de luz slim'),
    ('SV030', 'Papel para vallas Paper Blue · ancho 150 cm'),
    ('SV031', 'Papel fotográfico (alto 120 cm)'),
    ('SV032', 'Tela sintética (120 cm)')
)
insert into public.catalog_product_workflow_routes (organization_id, catalog_product_id, workflow_code, active)
select p.organization_id, p.id, 'review', true
from pending a
join public.catalog_products p on p.sku = a.sku and p.name = a.expected_name
join public.organizations o on o.id = p.organization_id and o.slug = 'visual-corp'
join public.production_workflow_templates t on t.organization_id = p.organization_id and t.code = 'review' and t.active
where p.is_published and not exists (
  select 1 from public.catalog_product_workflow_routes r
  where r.organization_id = p.organization_id and r.catalog_product_id = p.id
)
on conflict (organization_id, catalog_product_id) do nothing;
