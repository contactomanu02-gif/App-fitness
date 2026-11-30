-- Diagnóstico (solo lectura, solo cantidades y nombres de tablas).
select json_build_object(
 'db_mb', round(pg_database_size(current_database())/1048576.0,1),
 'tablas', (select json_agg(t) from (
    select n.nspname||'.'||c.relname as tabla, round(pg_total_relation_size(c.oid)/1048576.0,2) as mb, c.reltuples::bigint as filas
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where c.relkind='r' order by pg_total_relation_size(c.oid) desc limit 25) t),
 'storage', (select json_agg(s) from (select bucket_id, count(*) n, round(sum(coalesce((metadata->>'size')::bigint,0))/1048576.0,2) mb from storage.objects group by 1) s),
 'cron_runs', (select count(*) from cron.job_run_details),
 'cron_runs_viejos', (select count(*) from cron.job_run_details where start_time < now()-interval '7 days'),
 'cron_jobs', (select json_agg(j) from (select jobname, schedule, active from cron.job) j),
 'net_resp', (select count(*) from net._http_response),
 'sin_uso_idx', (select json_agg(i) from (
    select s.relname tabla, s.indexrelname idx, s.idx_scan, pg_size_pretty(pg_relation_size(s.indexrelid)) tam
    from pg_stat_user_indexes s join pg_index x on x.indexrelid=s.indexrelid
    where s.schemaname='public' and s.idx_scan=0 and not x.indisunique order by pg_relation_size(s.indexrelid) desc) i),
 'seq', (select json_agg(q) from (select relname, seq_scan, seq_tup_read, idx_scan, n_live_tup, n_dead_tup from pg_stat_user_tables where schemaname='public' order by seq_tup_read desc limit 15) q),
 'stats_reset', (select stats_reset from pg_stat_database where datname=current_database())
) as r;
