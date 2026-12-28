import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCompactInr, formatInr } from '../../lib/money';
import type { CloudProvider } from '../../lib/types';
import { ChartContainer } from './ChartContainer';

const PROVIDER_COLORS: Record<CloudProvider, string> = {
  aws: '#f97316',
  azure: '#0ea5e9',
  gcp: '#4f46e5',
  other: '#64748b',
};

interface ProviderPoint {
  provider: CloudProvider;
  totalMinor: number;
}

interface ProviderBreakdownChartProps {
  title?: string;
  subtitle?: string;
  data: ProviderPoint[];
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  onRetry?: () => void;
  height?: number;
}

export function ProviderBreakdownChart({
  title = 'Actual Spend by Provider',
  subtitle = 'Recorded expenditure distribution across cloud vendors',
  data,
  isLoading = false,
  isError = false,
  errorMessage,
  onRetry,
  height = 280,
}: ProviderBreakdownChartProps) {
  const nonZero = data.filter((d) => d.totalMinor > 0);

  return (
    <ChartContainer
      title={title}
      subtitle={subtitle}
      isLoading={isLoading}
      isError={isError}
      errorMessage={errorMessage}
      onRetry={onRetry}
      isEmpty={!isLoading && !isError && nonZero.length === 0}
      emptyTitle="No provider expenditure recorded"
      emptyDescription="No expenses recorded for this month and filter scope."
      height={height}
    >
      <BarChart
        data={data.map((d) => ({
          ...d,
          label: d.provider.toUpperCase(),
        }))}
        margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 11, fill: '#64748b' }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tickFormatter={(val: number) => formatCompactInr(val)}
          tick={{ fontSize: 11, fill: '#64748b' }}
          axisLine={false}
          tickLine={false}
          width={64}
        />
        <Tooltip
          contentStyle={{
            borderRadius: '10px',
            border: '1px solid #cbd5e1',
            fontSize: '12px',
          }}
          formatter={(value) => [
            formatInr(typeof value === 'number' ? value : Number(value ?? 0)),
            'Actual Spend',
          ]}
        />
        <Bar dataKey="totalMinor" radius={[6, 6, 0, 0]} maxBarSize={56}>
          {data.map((entry) => (
            <Cell
              key={entry.provider}
              fill={PROVIDER_COLORS[entry.provider] ?? '#64748b'}
            />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
