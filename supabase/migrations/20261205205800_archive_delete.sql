create schema archives_private;
revoke all on schema archives_private from public, anon, authenticated;
grant usage on schema archives_private to authenticated;

create function archives_private.delete_item(input_id uuid, expected_version integer)
returns void language plpgsql security definer set search_path = '' as $$
declare current_version integer;
begin
  if auth.uid() is null or not public.archives_is_officer() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if input_id is null or expected_version is null then
    raise exception 'Item and version required' using errcode = '22023';
  end if;

  select version into current_version
  from public.archive_items where id = input_id for update;
  if not found then
    raise exception 'Archive item not found' using errcode = 'P0002';
  end if;
  if current_version <> expected_version then
    raise exception 'Version conflict' using errcode = 'PT409';
  end if;

  delete from public.archive_published_assets where item_id = input_id;
  delete from public.archive_revisions where item_id = input_id;
  delete from public.archive_items where id = input_id;
end;
$$;
revoke all on function archives_private.delete_item(uuid, integer) from public, anon, authenticated;
grant execute on function archives_private.delete_item(uuid, integer) to authenticated;

create function public.archives_delete(input_id uuid, expected_version integer)
returns void language sql security invoker set search_path = '' as $$
  select archives_private.delete_item(input_id, expected_version);
$$;
revoke all on function public.archives_delete(uuid, integer) from public, anon, authenticated;
grant execute on function public.archives_delete(uuid, integer) to authenticated;
