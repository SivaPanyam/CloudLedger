import type { CloudProvider } from '../../lib/types';
import { Badge, type BadgeTone } from './Badge';

const providerMeta: Record<CloudProvider, { label: string; tone: BadgeTone }> = {
  aws: { label: 'AWS', tone: 'orange' },
  azure: { label: 'Azure', tone: 'sky' },
  gcp: { label: 'GCP', tone: 'indigo' },
  other: { label: 'Other', tone: 'neutral' },
};

export function ProviderBadge({
  provider,
  className = '',
}: {
  provider: CloudProvider | null | undefined;
  className?: string;
}) {
  if (!provider) {
    return (
      <Badge tone="neutral" className={className}>
        All Providers
      </Badge>
    );
  }
  const meta = providerMeta[provider] ?? { label: provider.toUpperCase(), tone: 'neutral' };
  return (
    <Badge tone={meta.tone} className={className}>
      {meta.label}
    </Badge>
  );
}
