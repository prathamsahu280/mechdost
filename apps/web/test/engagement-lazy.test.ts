import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// JS budget (CI 2026-12-01: /shop 180.5 KB > 180): the engagement timer loads after the page, never with it.
describe('analytics listener keeps growth code out of the first load', () => {
  const src = readFileSync(
    join(__dirname, '..', 'src', 'components', 'site', 'analytics-listener.tsx'),
    'utf8',
  );
  it('imports @/lib/engagement only dynamically (type imports allowed)', () => {
    expect(src).not.toMatch(/^import \{[^}]*\} from '@\/lib\/engagement'/m);
    expect(src).toMatch(/import\('@\/lib\/engagement'\)/);
  });
});
