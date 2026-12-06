-- Agenda a Edge Function "avisar" a cada 5 minutos. Rode no SQL Editor DEPOIS de publicar a função.
-- Os segredos vão para o Vault (não para arquivo versionado): troque os <...> só na hora de rodar.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('https://<SEU-PROJETO>.supabase.co/functions/v1/avisar', 'avisar_url');
select vault.create_secret('<MESMO VALOR DO SECRET CRON_SECRET DA FUNÇÃO>', 'cron_secret');

select cron.schedule('avisar-remedios', '*/5 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'avisar_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb
  );
$$);
