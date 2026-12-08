'use client';

import { lazy, type ReactNode } from 'react';
import { DeletionRequest } from './deletion-request';
import { ProfileApi } from './profile-api';

const SecurityCard = lazy(() => import('./security-card').then((m) => ({ default: m.SecurityCard })));

/**
 * Account → Profile on the API (real sign-in): the shared profile card with the customer's Security card, whose last
 * block is the "Delete my account" request. The staff version is Admin → My account (2026-12-08).
 */
export function CustomerProfileApi({ footer }: { footer: ReactNode }) {
  return (
    <ProfileApi
      footer={footer}
      security={(context) => <SecurityCard context={context} after={<DeletionRequest />} />}
    />
  );
}
