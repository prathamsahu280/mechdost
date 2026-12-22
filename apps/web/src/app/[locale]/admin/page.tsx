import type { Metadata } from 'next';
import { guardAdminPage } from '@/lib/admin-guard';
import { ADMIN_METADATA, AdminSectionContent } from './admin-section';

export async function generateMetadata(): Promise<Metadata> {
  await guardAdminPage();
  return ADMIN_METADATA;
}

export default async function AdminPage() {
  await guardAdminPage();
  return <AdminSectionContent section="overview" />;
}
