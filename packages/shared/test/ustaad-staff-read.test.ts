import { describe, expect, it } from 'vitest';
import { isUstaadStaffReadCall } from '../src/ustaad/staff-read';

describe('Mechanic Network staff read allowlist (Q-U-STAFF1)', () => {
  it('opens listed GET routes with or without the /v1 prefix and a query string', () => {
    expect(isUstaadStaffReadCall('GET', '/v1/ustaad/feed?tab=for_you')).toBe(true);
    expect(isUstaadStaffReadCall('get', '/ustaad/posts/0190-abc')).toBe(true);
    expect(isUstaadStaffReadCall('GET', '/ustaad/posts/0190-abc/comments')).toBe(true);
    expect(isUstaadStaffReadCall('GET', '/ustaad/profiles/ramesh_sahu')).toBe(true);
  });

  it('refuses every write and every unlisted read', () => {
    expect(isUstaadStaffReadCall('POST', '/ustaad/posts')).toBe(false);
    expect(isUstaadStaffReadCall('POST', '/ustaad/posts/x/like')).toBe(false);
    expect(isUstaadStaffReadCall('GET', '/ustaad/threads')).toBe(false);
    expect(isUstaadStaffReadCall('GET', '/ustaad/me/posts')).toBe(false);
    expect(isUstaadStaffReadCall('GET', '/ustaad/feed/limits')).toBe(false);
    expect(isUstaadStaffReadCall('GET', '/ustaad/posts/a/b/comments')).toBe(false);
    expect(isUstaadStaffReadCall('GET', '/ustaad/saves')).toBe(false);
  });
});
