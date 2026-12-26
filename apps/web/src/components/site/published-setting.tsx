import { getLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { DATA_MODE } from '@/lib/data-mode';
import { publishedPromise, type PromiseSetting } from '@/lib/site-config-content';
import { SettingValue } from './setting-value';

/**
 * A whole-number setting inside translated copy, e.g. `t.rich('…<min>15</min>…', { min: … })`: the value of Admin -> Settings, read
 * on the server as plain text, else the number written in the text. The demo has no API: there the browser fills in its own.
 */
export async function PublishedSetting({
  setting,
  fallback,
}: {
  setting: PromiseSetting;
  fallback: ReactNode;
}) {
  if (DATA_MODE !== 'api') return <SettingValue setting={setting} fallback={fallback} />;
  return <>{(await publishedPromise(setting, await getLocale())) ?? fallback}</>;
}
