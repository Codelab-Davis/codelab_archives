-- Uses identities established by security.sql; runs against disposable stubs only.
set role authenticated;
create temp table asset_fixture (id uuid, version integer);
insert into storage.objects(bucket_id,name) values
('archive-assets','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/photo.png'),
('archive-assets','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/draft.png');
insert into asset_fixture select id,version from public.archives_save(null,'event',
'{"title":"Asset test","slug":"asset-test","date":"2026-11-15","quarter":"Fall 2026","tags":[],"summary":"","coverImage":"/api/archive/asset?path=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa%2Fphoto.png","videoUrl":"","slidesUrl":"","body":"","description":"","type":"","url":""}',null);
reset role;
set role anon;
select public.test_assert(not public.archives_asset_is_published('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/photo.png'), 'draft asset is private');
select public.test_assert((select count(*)=0 from storage.objects), 'no draft storage objects for anon');
reset role;
set role authenticated;
do $$ begin
 perform public.archives_publish((select id from asset_fixture),1,array['bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/draft.png']);
 raise exception 'unreferenced asset published';
exception when invalid_parameter_value then null; end $$;
select public.archives_publish(id,version,array['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/photo.png']) from asset_fixture;
reset role;
set role anon;
select public.test_assert(public.archives_asset_is_published('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/photo.png'), 'published asset allowed');
select public.test_assert((select count(*)=0 from storage.objects), 'published storage object is not directly readable by anon');
select public.test_assert(not public.archives_asset_is_published('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/draft.png'), 'unreferenced upload private');
do $$ begin perform * from public.archive_published_assets; raise exception 'manifest exposed'; exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.archives_asset_publications('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/photo.png');
  raise exception 'backend lookup exposed';
exception when insufficient_privilege then null; end $$;
reset role;
set role service_role;
select public.test_assert(
  jsonb_array_length(public.archives_asset_publications('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/photo.png'))=1,
  'backend lookup returns a current published snapshot for the referenced object'
);
reset role;
set role authenticated;
select public.test_assert((select count(*)=2 from storage.objects where bucket_id='archive-assets' and name in ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/photo.png','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/draft.png')), 'officer can directly read published and draft storage objects');
select public.archives_set_status(id,'draft',2) from asset_fixture;
reset role;
set role anon;
select public.test_assert(not public.archives_asset_is_published('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/photo.png'), 'unpublished asset fails publication predicate');
select public.test_assert((select count(*)=0 from storage.objects), 'unpublished storage object private again');
reset role;
set role service_role;
select public.test_assert(
  public.archives_asset_publications('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/photo.png')='[]'::jsonb,
  'backend lookup stops returning the snapshot after unpublish'
);
reset role;
select 'published asset security tests passed' as result;

-- Delete a published item and its revisions and publication links, keeping storage intact.
set role authenticated;
select public.archives_publish(id,3,array['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/photo.png']) from asset_fixture;
do $$ begin
  perform public.archives_delete((select id from asset_fixture),3);
  raise exception 'stale delete succeeded';
exception when sqlstate 'PT409' then null; end $$;
select set_config('request.jwt.claims','{"sub":"22222222-2222-2222-2222-222222222222","email":"outsider@ucdavis.edu","app_metadata":{"provider":"google"}}',false);
do $$ begin
  perform public.archives_delete((select id from asset_fixture),4);
  raise exception 'non-officer delete succeeded';
exception when insufficient_privilege then null; end $$;
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111","email":"officer@ucdavis.edu","app_metadata":{"provider":"google"}}',false);
reset role;
set role anon;
do $$ begin
  perform public.archives_delete(gen_random_uuid(),1);
  raise exception 'anonymous delete succeeded';
exception when insufficient_privilege then null; end $$;
select public.test_assert(exists(select 1 from public.archive_published where slug='asset-test'), 'failed deletes keep publication live');
reset role;
set role authenticated;
select public.archives_delete(id,4) from asset_fixture;
select public.test_assert(not exists(select 1 from public.archive_items where id=(select id from asset_fixture)), 'published item deleted');
select public.test_assert(not exists(select 1 from public.archive_revisions where item_id=(select id from asset_fixture)), 'revision history deleted');
select public.test_assert(not public.archives_asset_is_published('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/photo.png'), 'deleted item no longer grants public asset access');
select public.test_assert(exists(select 1 from storage.objects where name='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/photo.png'), 'storage object retained');
truncate asset_fixture;
insert into asset_fixture select id,version from public.archives_save(null,'file',
'{"title":"Draft delete","slug":"draft-delete","date":"","quarter":"","tags":[],"summary":"","coverImage":"","videoUrl":"","slidesUrl":"","body":"","description":"","type":"link","url":"https://example.org/file.pdf"}',null);
select public.archives_delete(id,version) from asset_fixture;
select public.test_assert(not exists(select 1 from public.archive_items where id=(select id from asset_fixture)), 'draft item deleted');
reset role;
set role anon;
select public.test_assert(not exists(select 1 from public.archive_published where slug='asset-test'), 'deleted item no longer publicly listed');
reset role;
