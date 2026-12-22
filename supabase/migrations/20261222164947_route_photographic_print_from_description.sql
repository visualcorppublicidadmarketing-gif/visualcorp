-- El papel fotográfico de este artículo se vende como impresión fotográfica según su ficha.
update public.catalog_product_workflow_routes r
set workflow_code = 'print', active = true, updated_at = now()
from public.catalog_products p, public.organizations o
where p.id = r.catalog_product_id and p.organization_id = r.organization_id
  and o.id = p.organization_id and o.slug = 'visual-corp'
  and p.sku = 'SV031' and p.name = 'Papel fotográfico (alto 120 cm)'
  and p.description = 'Impresión fotográfica de máxima resolución con acabado gloss.'
  and p.is_published and r.workflow_code = 'review'
  and exists (select 1 from public.production_workflow_templates t where t.organization_id = r.organization_id and t.code = 'print' and t.active);
