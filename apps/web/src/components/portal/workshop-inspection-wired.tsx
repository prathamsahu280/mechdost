'use client';

import { useLocale } from 'next-intl';
import { useCallback } from 'react';
import { requestStage, type DemoServiceRequest } from '@/demo/store';
import { inspectionErrorKey, postInspection, type InspectionBody } from '@/lib/garage/inspection';
import { saveDemoInspection, useDemoInspection } from '@/lib/garage/inspection-demo';
import type { ServiceRequestDetail } from '@mechdost/shared/service-api';
import { WorkshopInspection, type InspectionSaveResult } from './workshop-inspection';

/** Real sign-in: posts to `POST /v1/workshop/requests/{code}/inspection`; 404, 403 and 409 are told in words. */
export function WorkshopInspectionApi({ detail }: { detail: ServiceRequestDetail }) {
  const locale = useLocale();
  const code = detail.code;
  const onSave = useCallback(
    async (body: InspectionBody): Promise<InspectionSaveResult> => {
      const res = await postInspection(locale, code, body);
      return res.ok ? { ok: true } : { ok: false, key: inspectionErrorKey(res.status, res.code) };
    },
    [locale, code],
  );
  return (
    <WorkshopInspection
      requestCode={code}
      vehicleType={detail.vehicle.type}
      odometerKm={detail.odometerKm}
      onSave={onSave}
    />
  );
}

/** Demo mode: saved in this browser tab (the demo store) and shown back on the job card. */
export function WorkshopInspectionDemo({ request: r }: { request: DemoServiceRequest }) {
  const saved = useDemoInspection(r.code);
  const onSave = useCallback(
    (body: InspectionBody): Promise<InspectionSaveResult> => {
      saveDemoInspection(r.code, body);
      return Promise.resolve({ ok: true });
    },
    [r.code],
  );
  const stage = requestStage(r);
  if (stage === 'requested' || stage === 'proposed' || stage === 'confirmed') return null;
  if (stage === 'billed' || stage === 'completed') return null;
  return (
    <WorkshopInspection
      requestCode={r.code}
      vehicleType={r.vehicleType}
      odometerKm={r.odometerKm ?? null}
      saved={saved}
      onSave={onSave}
    />
  );
}
