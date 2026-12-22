import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ADMIN_SECTIONS, type AdminSection } from '@/lib/sections';
import { guardAdminPage } from '@/lib/admin-guard';
import type { Locale } from '@/i18n/routing';
import { ADMIN_METADATA, AdminSectionContent } from '../admin-section';

type Section = Exclude<AdminSection, 'overview'>;
const SECTIONS = ADMIN_SECTIONS.filter((s): s is Section => s !== 'overview');
const isSection = (s: string): s is Section => (SECTIONS as readonly string[]).includes(s);

interface Props {
  params: Promise<{ locale: Locale; section: string }>;
}

/** Rendered per request (the staff hint is read first), so there is no build-time list of sections. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await guardAdminPage();
  if (!isSection((await params).section)) notFound();
  return ADMIN_METADATA;
}

export default async function AdminSectionPage({ params }: Props) {
  await guardAdminPage();
  const { section } = await params;
  if (!isSection(section)) notFound();
  return <AdminSectionContent section={section} />;
}
