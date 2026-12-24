-- 取り込みの再試行（/api/cron/retry-extract）を、今動かす必要があるか。
--
-- 心拍 Worker（workers/retry-heartbeat）が毎分これを聞き、真の時だけ Vercel を
-- 叩く。仕事が無いのに毎分 Vercel の関数を起こすと、それだけで CPU の枠を使う。
--
-- 真になる条件は、実際に行を拾う側（apps/web/lib/import/process.ts の
-- drainPending / retryDueErrors）と同じにする。拾えない行（raw や user_id が
-- 無い）を数えると、片付かないまま毎分叩き続ける。
--
-- 月間上限で止まっている over_quota は数えない。枠が空くまで片付かないので、
-- 数えると毎分叩き続ける。Worker が1時間に1回、条件を見ずに叩いて拾う。
--
-- **ログインしていない人も呼べる。** 返すのは「仕事があるか」の真偽値1つだけで、
-- 誰のものか・何件かは分からない。Worker に全部のデータを読める鍵
-- （service role）を持たせないための形。
create function public.has_due_inbound_work()
returns boolean
language sql stable security definer
set search_path to ''
as $$
  select exists (
    select 1 from public.inbound_emails
    where status = 'pending'
      and raw is not null
      and user_id is not null
  ) or exists (
    select 1 from public.inbound_emails
    where status = 'error'
      and raw is not null
      and user_id is not null
      and next_retry_at <= now()
  );
$$;

alter function public.has_due_inbound_work() owner to postgres;

revoke all on function public.has_due_inbound_work() from public;
grant execute on function public.has_due_inbound_work() to anon;

-- 誰でも何度でも呼べるので、行が増えても軽いままにする（error の側は
-- inbound_emails_retry_idx がある）。
create index inbound_emails_pending_idx on public.inbound_emails (received_at)
  where status = 'pending';
