import { RedirectGate } from '@/components/redirect-gate';

export default async function ShortLinkPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <RedirectGate slug={slug} />;
}
