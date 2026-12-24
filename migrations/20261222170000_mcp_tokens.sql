-- MCP tokens: personal tokens that let an AI assistant (Claude, any MCP client) read and
-- write one user's plan and workout log through /api/mcp (issue #9).
-- Only a SHA-256 hash of each token is stored; the token itself is shown once, when created.
create table public.mcp_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null default auth.uid() references auth."user"(id) on delete cascade,
  label        text not null check (char_length(label) between 1 and 40),
  token_hash   text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  -- First characters of the token, so the user can tell tokens apart in the list.
  token_prefix text not null check (char_length(token_prefix) <= 12),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);

create index mcp_tokens_user_idx on public.mcp_tokens (user_id);

alter table public.mcp_tokens enable row level security;

-- Users list, create and revoke (delete) their own tokens from Account settings.
-- No update policy: a token can't be edited, only replaced.
create policy "mcp_tokens_select_own" on public.mcp_tokens for select
  to authenticated using ((select auth.uid()) = user_id);
create policy "mcp_tokens_insert_own" on public.mcp_tokens for insert
  to authenticated with check ((select auth.uid()) = user_id);
create policy "mcp_tokens_delete_own" on public.mcp_tokens for delete
  to authenticated using ((select auth.uid()) = user_id);

grant select, insert, delete on public.mcp_tokens to authenticated;

-- The MCP server (server code, service_role) looks tokens up by hash and records last_used_at.
