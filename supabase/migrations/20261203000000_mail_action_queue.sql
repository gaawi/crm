-- Mail actions decided outside the app (Claude or ChatGPT reviewing the
-- inbox in the database): each row asks Vela to do something to a Gmail
-- conversation. The cron (every 5 minutes) applies them with the account's
-- own Gmail access and records the result. Nothing is ever deleted: archive
-- only removes the conversation from the inbox (it stays in All Mail).

create table if not exists mail_action_queue (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references gmail_accounts(id) on delete cascade,
  gmail_thread_id text not null,
  action text not null check (action in ('archive', 'read')),
  reason text,
  requested_by text not null default 'claude',
  requested_at timestamptz not null default now(),
  done_at timestamptz,
  error text,
  unique (account_id, gmail_thread_id, action)
);
create index if not exists mail_action_queue_pending_idx on mail_action_queue (requested_at) where done_at is null and error is null;

comment on table mail_action_queue is
  'Ask Vela to act on a Gmail conversation; the cron applies pending rows every 5 minutes. To archive one: insert (account_id from gmail_accounts.id, gmail_thread_id from messages.gmail_thread_id, action ''archive'', reason, requested_by ''chatgpt''). done_at is set when applied; error when Gmail refused.';
comment on column mail_action_queue.action is 'archive (remove from the inbox, kept in All Mail) or read (mark as read).';
comment on column mail_action_queue.reason is 'Why: e.g. "promotion", "newsletter", "no reply needed". Shown in logs.';
comment on column mail_action_queue.requested_by is 'Who asked: claude, chatgpt or owner.';
