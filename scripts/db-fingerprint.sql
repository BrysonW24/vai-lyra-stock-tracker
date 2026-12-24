-- db-fingerprint.sql - one line for every fact a restored database must share with its source.
--
-- Run it on both sides and compare the two outputs: no difference means the restore is whole. It
-- covers what is stored (row counts and a hash of the contents of every table) and what protects it
-- (constraints, row security, policies, grants, triggers, functions), because a restore that brings
-- the rows back without their policies would open everybody's holdings to everybody else.
--
-- Prints names, definitions, counts and hashes. Never a stored value. Owners are left out: a restore
-- runs as the new project's own role, so an owner may differ and nothing else may.
--
-- Usage:  psql "$DATABASE_URL" -X -q -At -v ON_ERROR_STOP=1 -f scripts/db-fingerprint.sql
set timezone = 'UTC';
set datestyle = 'ISO, YMD';
-- Definitions are printed the same way whatever the caller's search path is.
set search_path = pg_catalog;

-- What is stored: every table of the public schema, and the accounts they hang off.
select format(
  'select ''rows|%1$s.%2$s|'' || count(*) || ''|'' || coalesce(md5(string_agg(h, '''' order by h collate "C")), ''empty'') from (select md5(t::text) as h from %1$I.%2$I t) rows;',
  n.nspname, c.relname)
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p') and (n.nspname = 'public' or (n.nspname = 'auth' and c.relname in ('users', 'identities')))
order by n.nspname, c.relname
\gexec

-- A sequence moves outside every transaction, so on a database in use its number may have gone on since the
-- instant the rows were read. What must hold is that the next number it gives is not already taken.
select case when a.attname is null then format('select ''sequence|%1$s|no column'';', c.relname)
  else format('select ''sequence|%1$s|%2$s.%3$s|'' || case when s.last_value + s.is_called::int > coalesce((select max(%3$I) from public.%2$I), 0) then ''next number is free'' else ''next number is taken'' end from public.%1$I s;', c.relname, t.relname, a.attname) end
from pg_class c join pg_namespace n on n.oid = c.relnamespace
left join pg_depend d on d.classid = 'pg_class'::regclass and d.objid = c.oid and d.refclassid = 'pg_class'::regclass and d.deptype in ('a', 'i') and d.refobjsubid > 0
left join pg_class t on t.oid = d.refobjid
left join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
where c.relkind = 'S' and n.nspname = 'public'
order by c.relname
\gexec

select 'column|' || c.relname || '.' || a.attname || '|' || format_type(a.atttypid, a.atttypmod)
  || case when a.attnotnull then '|not null' else '|null allowed' end
  || '|' || a.attidentity::text || a.attgenerated::text || '|' || coalesce(pg_get_expr(d.adbin, d.adrelid), 'no default')
from pg_attribute a
join pg_class c on c.oid = a.attrelid
join pg_namespace n on n.oid = c.relnamespace
left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm') and a.attnum > 0 and not a.attisdropped
order by 1;

select 'constraint|' || con.conrelid::regclass || '.' || con.conname || '|' || con.contype::text || '|' || con.convalidated || '|' || pg_get_constraintdef(con.oid)
from pg_constraint con join pg_namespace n on n.oid = con.connamespace
where n.nspname = 'public'
order by 1;

select 'index|' || schemaname || '.' || indexname || '|' || indexdef from pg_indexes where schemaname = 'public' order by 1;

select 'view|' || c.relname || '|' || md5(pg_get_viewdef(c.oid)) || '|' || coalesce(array_to_string(c.reloptions, ','), '')
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('v', 'm')
order by 1;

select 'row security|' || c.relname || '|' || c.relrowsecurity || '|' || c.relforcerowsecurity
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p')
order by 1;

select 'policy|' || tablename || '.' || policyname || '|' || permissive || '|' || cmd || '|' || array_to_string(roles, ',') || '|' || coalesce(qual, '') || '|' || coalesce(with_check, '')
from pg_policies where schemaname = 'public'
order by 1;

-- The sign-up trigger sits on auth.users but is Lyra's own, so triggers are taken by what they call.
select 'trigger|' || t.tgrelid::regclass || '.' || t.tgname || '|' || t.tgenabled::text || '|' || pg_get_triggerdef(t.oid)
from pg_trigger t
join pg_proc p on p.oid = t.tgfoid
join pg_namespace n on n.oid = p.pronamespace
where not t.tgisinternal and n.nspname = 'public'
order by 1;

-- Functions an extension brings are the extension's, not the backup's.
select 'function|' || p.oid::regprocedure || '|' || p.prosecdef || '|' || md5(pg_get_functiondef(p.oid))
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind in ('f', 'p')
  and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
order by 1;

-- Who may do what, as pairs of role and right. The owner's own rights are left out with the owner.
with held as (
  select 'grant|' || c.relkind::text || ' ' || c.relname as object, c.relowner as owner,
    coalesce(c.relacl, acldefault(case when c.relkind = 'S' then 's' else 'r' end::"char", c.relowner)) as acl
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'S')
  union all
  select 'grant|column ' || c.relname || '.' || a.attname, c.relowner, a.attacl
  from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and a.attacl is not null
  union all
  select 'grant|function ' || p.oid::regprocedure, p.proowner, coalesce(p.proacl, acldefault('f', p.proowner))
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
)
select held.object || '|' || case when e.grantee = 0 then 'everyone' else e.grantee::regrole::text end || '|' || e.privilege_type || case when e.is_grantable then ' with grant' else '' end
from held, aclexplode(held.acl) e
where e.grantee <> held.owner
order by 1;

-- What the next table, function or sequence will be open to: set for the role that owns the tables.
select distinct 'default right|' || d.defaclobjtype::text || '|' || case when e.grantee = 0 then 'everyone' else e.grantee::regrole::text end || '|' || e.privilege_type || case when e.is_grantable then ' with grant' else '' end
from pg_default_acl d join pg_namespace n on n.oid = d.defaclnamespace, aclexplode(d.defaclacl) e
where n.nspname = 'public' and e.grantee <> d.defaclrole
  and d.defaclrole in (select relowner from pg_class c where c.relnamespace = n.oid and c.relkind in ('r', 'p'))
order by 1;
