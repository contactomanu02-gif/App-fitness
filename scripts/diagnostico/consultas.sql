select json_agg(x) as r from (
 select calls, round(total_exec_time::numeric,0) total_ms, round(mean_exec_time::numeric,2) media_ms, rows,
   left(regexp_replace(query,'\s+',' ','g'),160) q
 from extensions.pg_stat_statements
 where query not ilike '%pg_stat%' and query not ilike '%pg_catalog%'
 order by total_exec_time desc limit 30) x;
