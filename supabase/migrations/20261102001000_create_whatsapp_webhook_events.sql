create table if not exists public.whatsapp_webhook_events (
  message_id text primary key,
  from_number text not null,
  message_text text not null,
  conversation_id text not null,
  phone_number_id text,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'failed')),
  attempts integer not null default 0,
  last_error text,
  received_at timestamptz not null default now(),
  started_at timestamptz,
  processed_at timestamptz
);

create index if not exists whatsapp_webhook_events_status_idx
  on public.whatsapp_webhook_events (status, received_at);

alter table public.whatsapp_webhook_events enable row level security;

comment on table public.whatsapp_webhook_events is 'Cola duradera y deduplicada para mensajes entrantes de WhatsApp Cloud API';
