-- One private inventory per Supabase Auth user. Photos live with their row so
-- deleting an item or removing its listing also revokes access to its image.
create table public.catalogs (
  owner uuid primary key default auth.uid() references auth.users on delete cascade,
  share_key uuid not null unique default gen_random_uuid()
);
create table public.scents (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  identity_key text not null check (length(identity_key) between 1 and 512),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 24000),
  quantity integer not null check (quantity between 1 and 99999),
  photo text check (length(photo) <= 700000 and starts_with(photo, '/9j/')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  unique (owner, identity_key),
  check (length(btrim(data->>'name')) > 0 and length(btrim(data->>'brand')) > 0),
  check ((photo is null) = (data->>'signature' is null)),
  check (data->>'purchase' is null or coalesce(data #>> '{purchase,currency}', '') in ('USD','EUR')),
  check (data->>'retail' is null or coalesce(data #>> '{retail,currency}', '') in ('USD','EUR')),
  check (data->>'listing' is null or (
    jsonb_typeof(data->'listing') = 'object'
    and data->'listing' ?& array['amount','currency']
    and data->'listing'->>'amount' ~ '^[0-9]{1,12}([.][0-9]{1,2})?$'
    and coalesce(data #>> '{listing,currency}', '') in ('USD','EUR')
  ))
);
create index scents_owner_order on public.scents (owner, created_at desc, id);

alter table public.scents enable row level security;
alter table public.catalogs enable row level security;
revoke all on public.scents, public.catalogs from public, anon, authenticated;
grant select, insert, update, delete on public.scents to authenticated;
grant select, insert on public.catalogs to authenticated;
create policy own_scents on public.scents for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy own_catalog on public.catalogs for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

create function public.my_catalog() returns uuid
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.catalogs (owner) values (auth.uid()) on conflict do nothing;
  return (select share_key from public.catalogs where owner = auth.uid());
end;
$$;

-- The same item may be added concurrently from multiple devices. On a
-- duplicate keep the description, private notes, listing and original photo,
-- update supplied per-bottle prices and atomically increment the count.
create function public.add_scent(p_identity text, p_data jsonb, p_quantity integer, p_photo text)
returns uuid language sql security invoker set search_path = '' as $$
  insert into public.scents as s (identity_key, data, quantity, photo)
  values (p_identity, p_data, p_quantity, p_photo)
  on conflict (owner, identity_key) do update set
    quantity = s.quantity + excluded.quantity,
    version = s.version + 1,
    photo = coalesce(s.photo, excluded.photo),
    data = s.data || jsonb_strip_nulls(jsonb_build_object(
      'purchase', excluded.data->'purchase',
      'retail', excluded.data->'retail',
      'signature', coalesce(s.data->>'signature', excluded.data->>'signature')
    ))
  returning id;
$$;

-- Public readers have no table grants. Return only the approved fields, and
-- recheck membership when a browser requests an individual photo.
create function public.read_catalog(p_key uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'brand', s.data->>'brand', 'name', s.data->>'name',
      'description', s.data->>'description', 'size', s.data->'size',
      'concentration', s.data->>'concentration', 'hasPhoto', s.photo is not null,
      'listing', jsonb_build_object('currency', s.data->'listing'->>'currency',
                                    'amount', s.data->'listing'->>'amount')
    ) order by s.created_at desc, s.id)
    from public.scents s
    where s.owner = c.owner and s.data->>'listing' is not null
  ), '[]'::jsonb)
  from public.catalogs c where c.share_key = p_key;
$$;
create function public.read_catalog_photo(p_key uuid, p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select s.photo from public.catalogs c join public.scents s on c.owner = s.owner
  where c.share_key = p_key and s.id = p_id and s.data->>'listing' is not null;
$$;

revoke execute on function public.my_catalog(), public.add_scent(text,jsonb,integer,text),
  public.read_catalog(uuid), public.read_catalog_photo(uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.my_catalog(), public.add_scent(text,jsonb,integer,text)
  to authenticated;
grant execute on function public.read_catalog(uuid), public.read_catalog_photo(uuid,uuid)
  to anon, authenticated;
