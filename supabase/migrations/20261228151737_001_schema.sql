-- Tables for Sentinel-Guard (SPEC section 6).

create table public.organizations (
  org_id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.api_keys (
  key_id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations,
  key_hash text not null unique,
  key_encrypted text not null,
  status text not null default 'active' check (status in ('active', 'revoked')),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  check ((status = 'revoked') = (revoked_at is not null))
);
create unique index one_active_key_per_org on public.api_keys (org_id) where status = 'active';
create index api_keys_org on public.api_keys (org_id);

create table public.detection_settings (
  org_id uuid primary key references public.organizations,
  malicious_threshold numeric(5, 4) not null check (malicious_threshold between 0 and 1),
  suspicious_threshold numeric(5, 4) not null check (suspicious_threshold between 0 and 1),
  w_nlp numeric(5, 4) not null default 0.5 check (w_nlp between 0 and 1),
  w_url numeric(5, 4) not null default 0.5 check (w_url between 0 and 1),
  updated_at timestamptz not null default now(),
  check (suspicious_threshold < malicious_threshold),
  check (w_nlp + w_url = 1)
);

create table public.scan_events (
  event_id uuid primary key,
  org_id uuid not null references public.organizations,
  created_at timestamptz not null default now(),
  payload_hash text not null,
  payload_text text,
  nlp_score numeric(5, 4) not null check (nlp_score between 0 and 1),
  url_score numeric(5, 4) check (url_score between 0 and 1),
  composite_score numeric(5, 4) not null check (composite_score between 0 and 1),
  verdict text not null check (verdict in ('Safe', 'Suspicious', 'Malicious')),
  low_confidence boolean not null,
  urls_truncated boolean not null,
  language text not null,
  language_confidence numeric(5, 4) not null,
  indicators jsonb not null,
  nlp_model_version text not null,
  url_model_version text not null,
  source_ip_hash text not null,
  check (verdict <> 'Safe' or not (low_confidence or urls_truncated))
);
create index scan_events_newest on public.scan_events (org_id, created_at desc, event_id desc);
create index scan_events_verdict on public.scan_events (org_id, verdict);
-- 'simple' keeps words as they are, so search also works for Urdu and Arabic.
create index scan_events_words on public.scan_events
  using gin (to_tsvector('simple', coalesce(payload_text, '')));

-- True labels of messages posted by the live sender, for the running accuracy.
create table public.stream_truth (
  event_id uuid primary key references public.scan_events,
  org_id uuid not null references public.organizations,
  is_malicious boolean not null,
  source text not null,
  created_at timestamptz not null default now()
);
create index stream_truth_newest on public.stream_truth (org_id, created_at desc);
