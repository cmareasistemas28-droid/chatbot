create table if not exists public.conversation_context (
  conversation_id text primary key,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  expires_at timestamptz
);

alter table public.conversation_context enable row level security;

comment on table public.conversation_context is 'Memoria de corto plazo del chatbot por conversationId';
