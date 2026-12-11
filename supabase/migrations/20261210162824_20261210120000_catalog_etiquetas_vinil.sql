-- Agrega productos confirmados de Etiquetas en Vinil Normal y Vinil Normal + Laminación
-- Plancha completa (90x90 cm) con escalas por volumen y Media Plancha (90x45 cm), tarifa Normal únicamente.

set local app.pos_rpc_bypass = 'true';

with org as (
  select id
  from public.organizations
  where slug = 'visual-corp'
  limit 1
)
insert into public.catalog_products (
  id,
  organization_id,
  name,
  slug,
  description,
  product_type,
  category_id,
  subcategory_id,
  subcategory,
  calc_type,
  price,
  price_inst,
  price_corp,
  price_scales,
  custom_options,
  currency,
  is_featured,
  is_published,
  sort_order,
  image_url,
  images,
  features,
  product_kind,
  sku
)
select
  item.id,
  org.id,
  item.name,
  item.slug,
  item.description,
  'service',
  'cat-taller',
  'sub-impresiones',
  'Etiquetas y Stickers',
  item.calc_type,
  item.price,
  null,
  null,
  item.price_scales,
  item.custom_options,
  'USD',
  item.is_featured,
  true,
  item.sort_order,
  '/images/catalog-products/etiqueta_base.webp',
  '["/images/catalog-products/etiqueta_base.webp","/images/catalog-products/44_Etiquetas_Fanta.webp"]'::jsonb,
  item.features,
  'catalog',
  item.id
from org
cross join (
  values
    (
      'etiquetas_vinil_normal_plancha',
      'Etiquetas en Vinil Normal — Plancha (90 × 90 cm)',
      'etiquetas-vinil-normal-plancha',
      'Impresión y troquelado de etiquetas adhesivas en vinil normal por plancha de 90 × 90 cm. Escalas: 1 plancha $15, desde 3 planchas $12 c/u, desde 10 planchas $8 c/u. Diseño opcional desde $5 según complejidad.',
      'scale',
      15.0000::numeric,
      '[{"qty":1,"pvp":15,"price_inst":null,"price_corp":null},{"qty":3,"pvp":12,"price_inst":null,"price_corp":null},{"qty":10,"pvp":8,"price_inst":null,"price_corp":null}]'::jsonb,
      '{"unit":"plancha","sheet_width_cm":90,"sheet_height_cm":90,"allow_design":true,"suggested_design_fee":5,"design_note":"Desde $5 según complejidad del diseño","allow_eyelets":false,"label_material":"vinil_normal","label_sheet_kind":"full"}'::jsonb,
      true,
      35,
      '["Plancha útil 90 × 90 cm","Troquelado incluido","1 plancha $15 · 3+ $12 c/u · 10+ $8 c/u","Diseño opcional desde $5 según complejidad"]'::jsonb
    ),
    (
      'etiquetas_vinil_normal_media_plancha',
      'Etiquetas en Vinil Normal — Media Plancha (90 × 45 cm)',
      'etiquetas-vinil-normal-media-plancha',
      'Impresión y troquelado de etiquetas adhesivas en vinil normal por media plancha de 90 × 45 cm. Tarifa Normal $8. Diseño opcional desde $5 según complejidad.',
      'unit',
      8.0000::numeric,
      '[]'::jsonb,
      '{"unit":"media plancha","sheet_width_cm":90,"sheet_height_cm":45,"allow_design":true,"suggested_design_fee":5,"design_note":"Desde $5 según complejidad del diseño","allow_eyelets":false,"label_material":"vinil_normal","label_sheet_kind":"half"}'::jsonb,
      false,
      36,
      '["Media plancha 90 × 45 cm","Troquelado incluido","Tarifa Normal $8","Diseño opcional desde $5 según complejidad"]'::jsonb
    ),
    (
      'etiquetas_vinil_laminado_plancha',
      'Etiquetas en Vinil Normal + Laminación — Plancha (90 × 90 cm)',
      'etiquetas-vinil-laminado-plancha',
      'Impresión, laminado protector y troquelado de etiquetas adhesivas en vinil por plancha de 90 × 90 cm. Escalas: 1 plancha $20, desde 3 planchas $15 c/u, desde 10 planchas $12 c/u. Diseño opcional desde $5 según complejidad.',
      'scale',
      20.0000::numeric,
      '[{"qty":1,"pvp":20,"price_inst":null,"price_corp":null},{"qty":3,"pvp":15,"price_inst":null,"price_corp":null},{"qty":10,"pvp":12,"price_inst":null,"price_corp":null}]'::jsonb,
      '{"unit":"plancha","sheet_width_cm":90,"sheet_height_cm":90,"allow_design":true,"suggested_design_fee":5,"design_note":"Desde $5 según complejidad del diseño","allow_eyelets":false,"label_material":"vinil_laminado","label_sheet_kind":"full"}'::jsonb,
      true,
      37,
      '["Plancha útil 90 × 90 cm con laminación","Mayor resistencia a roce y humedad","1 plancha $20 · 3+ $15 c/u · 10+ $12 c/u","Diseño opcional desde $5 según complejidad"]'::jsonb
    ),
    (
      'etiquetas_vinil_laminado_media_plancha',
      'Etiquetas en Vinil Normal + Laminación — Media Plancha (90 × 45 cm)',
      'etiquetas-vinil-laminado-media-plancha',
      'Impresión, laminado protector y troquelado de etiquetas adhesivas en vinil por media plancha de 90 × 45 cm. Tarifa Normal $10. Diseño opcional desde $5 según complejidad.',
      'unit',
      10.0000::numeric,
      '[]'::jsonb,
      '{"unit":"media plancha","sheet_width_cm":90,"sheet_height_cm":45,"allow_design":true,"suggested_design_fee":5,"design_note":"Desde $5 según complejidad del diseño","allow_eyelets":false,"label_material":"vinil_laminado","label_sheet_kind":"half"}'::jsonb,
      false,
      38,
      '["Media plancha 90 × 45 cm con laminación","Mayor resistencia a roce y humedad","Tarifa Normal $10","Diseño opcional desde $5 según complejidad"]'::jsonb
    )
) as item(id, name, slug, description, calc_type, price, price_scales, custom_options, is_featured, sort_order, features)
on conflict (id) do update
set
  name = excluded.name,
  slug = excluded.slug,
  description = excluded.description,
  product_type = excluded.product_type,
  category_id = excluded.category_id,
  subcategory_id = excluded.subcategory_id,
  subcategory = excluded.subcategory,
  calc_type = excluded.calc_type,
  price = excluded.price,
  price_inst = null,
  price_corp = null,
  price_scales = excluded.price_scales,
  custom_options = excluded.custom_options,
  currency = excluded.currency,
  is_featured = excluded.is_featured,
  is_published = true,
  sort_order = excluded.sort_order,
  image_url = excluded.image_url,
  images = excluded.images,
  features = excluded.features,
  product_kind = excluded.product_kind,
  updated_at = now();

set local app.pos_rpc_bypass = 'false';
