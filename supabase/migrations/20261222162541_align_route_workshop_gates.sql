-- Alinea las etapas finales con los controles de producción existentes.
-- Solo modifica las tres plantillas nuevas cuando conservan su clave inicial.
update public.production_workflow_templates t
set steps = jsonb_set(t.steps, '{3,key}', '"workshop"'::jsonb), updated_at = now()
from public.organizations o
where o.id = t.organization_id and o.slug = 'visual-corp'
  and jsonb_array_length(t.steps) = 4
  and ((t.code = 'dtf_textile' and t.steps->3->>'key' = 'transfer')
    or (t.code = 'rigid_vinyl' and t.steps->3->>'key' = 'mount')
    or (t.code = 'print_bind' and t.steps->3->>'key' = 'bind'));
