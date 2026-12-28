import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCompactInr, formatInr } from '../../lib/money';
import { ChartContainer } from './ChartContainer';

export interface ProjectCostPoint {
  name: string;
  actualSpendMinor: number;
  estimatedMonthlyResourceCostMinor?: number;
}

interface ProjectCostChartProps {
  title?: string;
  subtitle?: string;
  data: ProjectCostPoint[];
  showEstimated?: boolean;
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  onRetry?: () => void;
  height?: number;
}

export function ProjectCostChart({
  title = 'Cost by Project',
  subtitle = 'Actual monthly expenses vs estimated inventory run-rate per project',
  data,
  showEstimated = false,
  isLoading = false,
  isError = false,
  errorMessage,
  onRetry,
  height = 280,
}: ProjectCostChartProps) {
  const hasData = data.some(
    (d) =>
      d.actualSpendMinor > 0 || (showEstimated && (d.estimatedMonthlyResourceCostMinor ?? 0) > 0),
  );

  return (
    <ChartContainer
      title={title}
      subtitle={subtitle}
      isLoading={isLoading}
      isError={isError}
      errorMessage={errorMessage}
      onRetry={onRetry}
      isEmpty={!isLoading && !isError && (data.length === 0 || !hasData)}
      emptyTitle="No project spend data"
      emptyDescription="No expenses or resources recorded across projects for this period."
      height={height}
    >
      <BarChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
        <XAxis
          dataKey="name"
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
          formatter={(value, name) => [
            formatInr(typeof value === 'number' ? value : Number(value ?? 0)),
            name === 'actualSpendMinor'
              ? 'Actual Expenditure'
              : 'Est. Monthly Resource Cost',
          ]}
        />
        {showEstimated && (
          <Legend
            formatter={(value: string) =>
              value === 'actualSpendMinor'
                ? 'Actual Expenditure'
                : 'Est. Monthly Resource Cost'
            }
          />
        )}
        <Bar
          dataKey="actualSpendMinor"
          fill="#4f46e5"
          radius={[4, 4, 0, 0]}
          maxBarSize={36}
        />
        {showEstimated && (
          <Bar
            dataKey="estimatedMonthlyResourceCostMinor"
            fill="#0d9488"
            radius={[4, 4, 0, 0]}
            maxBarSize={36}
          />
        )}
      </BarChart>
    </ChartContainer>
  );
}
