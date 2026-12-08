// The per-instance TTL cache lives with the repositories since 2026-12-08 (they cache read-mostly lookups too, egress).
export { TtlCache } from '@mechdost/db/repo';
