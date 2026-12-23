-- Secure, privacy-preserving public customer self-registration RPC.
-- Used by /registro-cliente (Visual Corp & Gigaprint) to create or enrich
-- rows in public.customers without exposing existing customer records.

create or replace function public.register_public_customer(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_honeypot text;
  v_full_name text;
  v_phone text;
  v_phone_digits text;
  v_phone_tail text;
  v_email text;
  v_doc text;
  v_doc_digits text;
  v_customer_type text;
  v_company text;
  v_contact_person text;
  v_city text;
  v_address text;
  v_maps_url text;
  v_interests text;
  v_preferred_channel text;
  v_brand text;
  v_advisor text;
  v_source text;
  v_tags text[];
  v_existing record;
  v_new_prefs jsonb;
  v_merged_prefs jsonb;
  v_merged_tags text[];
  v_key text;
  v_val text;
begin
  -- Honeypot: pretend success so bots do not retry aggressively.
  v_honeypot := btrim(coalesce(payload->>'website_hp', ''));
  if v_honeypot <> '' then
    return jsonb_build_object('ok', true, 'mode', 'created');
  end if;

  select o.id into v_org
  from public.organizations o
  where o.slug = 'visual-corp'
  limit 1;

  if v_org is null then
    raise exception 'Organización no disponible.';
  end if;

  v_full_name := left(btrim(coalesce(payload->>'full_name', '')), 140);
  v_phone := left(btrim(coalesce(payload->>'phone', '')), 40);
  v_phone_digits := regexp_replace(v_phone, '\D', '', 'g');

  if char_length(v_full_name) < 2 then
    raise exception 'Ingresa tu nombre completo o razón social.';
  end if;
  if char_length(v_phone_digits) < 7 or char_length(v_phone_digits) > 16 then
    raise exception 'Ingresa un número de WhatsApp o teléfono válido.';
  end if;

  v_phone_tail := right(v_phone_digits, 9);
  v_email := left(lower(btrim(coalesce(payload->>'email', ''))), 160);
  if v_email <> '' and v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'El correo electrónico no tiene un formato válido.';
  end if;

  v_doc := left(btrim(coalesce(payload->>'document_reference', '')), 20);
  v_doc_digits := regexp_replace(v_doc, '\D', '', 'g');

  v_customer_type := lower(btrim(coalesce(payload->>'customer_type', '')));
  if v_customer_type not in ('', 'person', 'business', 'organization', 'reseller') then
    v_customer_type := '';
  end if;

  v_company := left(btrim(coalesce(payload->>'company', '')), 140);
  v_contact_person := left(btrim(coalesce(payload->>'contact_person', '')), 120);
  v_city := left(btrim(coalesce(payload->>'city', '')), 100);
  v_address := left(btrim(coalesce(payload->>'address', '')), 240);
  v_maps_url := left(btrim(coalesce(payload->>'maps_url', '')), 500);
  if v_maps_url <> '' and v_maps_url !~* '^https?://' then
    v_maps_url := '';
  end if;
  v_interests := left(btrim(coalesce(payload->>'interests', '')), 400);
  v_preferred_channel := left(btrim(coalesce(payload->>'preferred_channel', 'whatsapp')), 40);
  if v_preferred_channel = '' then
    v_preferred_channel := 'whatsapp';
  end if;

  v_brand := lower(btrim(coalesce(payload->>'brand', 'visualcorp')));
  if v_brand <> 'gigaprint' then
    v_brand := 'visualcorp';
  end if;

  v_advisor := left(btrim(coalesce(payload->>'advisor_label', '')), 80);
  if v_advisor <> '' then
    v_source := 'Autoregistro WhatsApp · ' || v_advisor;
  else
    v_source := 'Autoregistro WhatsApp';
  end if;

  v_tags := array['autoregistro'];
  if v_brand = 'gigaprint' then
    v_tags := array_append(v_tags, 'gigaprint');
  end if;

  v_new_prefs := jsonb_strip_nulls(jsonb_build_object(
    'customerType', nullif(v_customer_type, ''),
    'company', nullif(v_company, ''),
    'contactPerson', nullif(v_contact_person, ''),
    'city', nullif(v_city, ''),
    'source', v_source,
    'preferredChannel', v_preferred_channel,
    'interests', nullif(v_interests, ''),
    'address', nullif(v_address, ''),
    'mapsUrl', nullif(v_maps_url, ''),
    'brand', case when v_brand = 'gigaprint' then 'Gigaprint' else 'Visual Corp' end
  ));

  -- Bypass interactive-staff trigger only inside this validated public registration RPC.
  perform set_config('app.pos_rpc_bypass', 'true', true);

  -- Anti-duplicate lookup: match by normalized tax ID (10+ digits) or last 9 phone digits.
  select c.id, c.email, c.document_reference, c.preferences, c.tags, c.customer_type
  into v_existing
  from public.customers c
  where c.organization_id = v_org
    and (
      (char_length(v_doc_digits) >= 10 and regexp_replace(coalesce(c.document_reference, ''), '\D', '', 'g') = v_doc_digits)
      or (char_length(v_phone_tail) = 9 and right(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), 9) = v_phone_tail)
    )
  order by c.updated_at desc
  limit 1;

  if v_existing.id is not null then
    -- Enrich ONLY blank/missing fields so existing staff edits are never clobbered.
    v_merged_prefs := coalesce(v_existing.preferences, '{}'::jsonb);
    for v_key, v_val in select key, value from jsonb_each_text(v_new_prefs) loop
      if coalesce(btrim(v_merged_prefs->>v_key), '') = '' and coalesce(btrim(v_val), '') <> '' then
        v_merged_prefs := jsonb_set(v_merged_prefs, array[v_key], to_jsonb(v_val), true);
      end if;
    end loop;

    select array_agg(distinct t) into v_merged_tags
    from unnest(coalesce(v_existing.tags, array[]::text[]) || v_tags) as t
    where btrim(t) <> '';

    update public.customers
    set
      email = case when btrim(coalesce(email, '')) = '' and v_email <> '' then v_email else email end,
      document_reference = case when btrim(coalesce(document_reference, '')) = '' and v_doc <> '' then v_doc else document_reference end,
      customer_type = coalesce(nullif(btrim(coalesce(customer_type, '')), ''), nullif(v_customer_type, '')),
      preferences = v_merged_prefs,
      tags = coalesce(v_merged_tags, tags),
      updated_at = now()
    where id = v_existing.id;

    return jsonb_build_object('ok', true, 'mode', 'updated');
  end if;

  insert into public.customers (
    organization_id,
    full_name,
    phone,
    email,
    document_reference,
    notes,
    preferences,
    tags,
    customer_type
  ) values (
    v_org,
    v_full_name,
    v_phone,
    v_email,
    v_doc,
    '',
    v_new_prefs,
    v_tags,
    nullif(v_customer_type, '')
  );

  return jsonb_build_object('ok', true, 'mode', 'created');
end;
$$;

revoke all on function public.register_public_customer(jsonb) from public;
grant execute on function public.register_public_customer(jsonb) to anon, authenticated;
