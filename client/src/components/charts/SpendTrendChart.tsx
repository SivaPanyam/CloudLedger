import {
  Area,
  AreaChart,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatMonthLabel } from '../../lib/dates';
import { formatCompactInr, formatInr } from '../../lib/money';
import { ChartContainer } from './ChartContainer';

export interface SpendTrendPoint {
  label: string;
  actualSpendMinor: number;
  budgetLimitMinor?: number | null;
}

interface SpendTrendChartProps {
  title?: string;
  subtitle?: string;
  data: SpendTrendPoint[];
  isMonthAxis?: boolean;
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  onRetry?: () => void;
  height?: number;
}

export function SpendTrendChart({
  title = 'Monthly Actual Spend Trend',
  subtitle = 'Recorded INR expenses across billing months (IST)',
  data,
  isMonthAxis = true,
  isLoading = false,
  isError = false,
  errorMessage,
  onRetry,
  height = 280,
}: SpendTrendChartProps) {
  const hasAnySpend = data.some((d) => d.actualSpendMinor > 0);
  const formatted = data.map((d) => ({
    ...d,
    displayLabel: isMonthAxis ? formatMonthLabel(d.label) : d.label.slice(5),
  }));

  return (
    <ChartContainer
      title={title}
      subtitle={subtitle}
      isLoading={isLoading}
      isError={isError}
      errorMessage={errorMessage}
      onRetry={onRetry}
      isEmpty={!isLoading && !isError && (data.length === 0 || !hasAnySpend)}
      emptyTitle="No expenditure recorded yet"
      emptyDescription="Add manual expenses or import a CSV ledger to visualize spend trends."
      height={height}
    >
      <AreaChart data={formatted} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="spendGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.28} />
            <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
        <XAxis
          dataKey="displayLabel"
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
        <Area
          type="monotone"
          dataKey="actualSpendMinor"
          stroke="#4f46e5"
          strokeWidth={2.2}
          fill="url(#spendGradient)"
          activeDot={{ r: 5 }}
        />
      </AreaChart>
    </ChartContainer>
  );
}
