import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrency } from '../lib/api.ts';
import type { MonthlyPerformancePoint } from '../types/gms.ts';

interface MonthlyPerformanceChartProps {
  data: MonthlyPerformancePoint[];
  currency: string;
  loading?: boolean;
}

export const MonthlyPerformanceChart: React.FC<MonthlyPerformanceChartProps> = ({
  data,
  currency,
  loading = false,
}) => {
  const totalRevenue = data.reduce((sum, p) => sum + p.revenue, 0);
  const totalHours = data.reduce((sum, p) => sum + p.laborHours, 0);

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Monthly Revenue vs Labor Hours
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Trailing 6-month shop production combining invoiced &amp; approved
            RO revenue against technician labor hours
          </p>
        </div>

        <div className="flex items-center gap-5 text-xs shrink-0">
          <div>
            <span className="text-slate-500">6-Mo Revenue: </span>
            <span className="font-mono font-semibold text-slate-900">
              {formatCurrency(totalRevenue, currency)}
            </span>
          </div>
          <div>
            <span className="text-slate-500">6-Mo Labor: </span>
            <span className="font-mono font-semibold text-amber-700">
              {totalHours.toFixed(1)} hrs
            </span>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="h-[300px] flex items-center justify-center text-xs text-slate-500">
          Loading shop performance metrics...
        </div>
      ) : data.length === 0 ? (
        <div className="h-[300px] flex items-center justify-center text-xs text-slate-500">
          No monthly revenue or labor activity recorded yet.
        </div>
      ) : (
        <div className="pt-4 h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
              barGap={6}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#E2E8F0"
              />
              <XAxis
                dataKey="label"
                tick={{ fill: '#475569', fontSize: 12 }}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
              />
              <YAxis
                yAxisId="revenue"
                orientation="left"
                tick={{ fill: '#0F172A', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(value: number) =>
                  value >= 1000 ? `$${(value / 1000).toFixed(1)}k` : `$${value}`
                }
              />
              <YAxis
                yAxisId="hours"
                orientation="right"
                tick={{ fill: '#B45309', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(value: number) => `${value}h`}
              />
              <Tooltip
                cursor={{ fill: '#F8FAFC' }}
                content={({ active, payload, label }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const point = payload[0]?.payload as MonthlyPerformancePoint;
                  return (
                    <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm text-xs space-y-1">
                      <div className="font-semibold text-slate-900">
                        {label} ·{' '}
                        <span className="font-mono text-slate-500">
                          {point.repairOrderCount} ROs
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-6 text-slate-700">
                        <span>Revenue</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatCurrency(point.revenue, currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-6 text-amber-800">
                        <span>Labor Hours</span>
                        <span className="font-mono font-semibold">
                          {point.laborHours.toFixed(2)} hrs
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                iconType="square"
              />
              <Bar
                yAxisId="revenue"
                dataKey="revenue"
                name={`Revenue (${currency})`}
                fill="#0F172A"
                radius={[4, 4, 0, 0]}
                maxBarSize={42}
              />
              <Bar
                yAxisId="hours"
                dataKey="laborHours"
                name="Labor Hours"
                fill="#D97706"
                radius={[4, 4, 0, 0]}
                maxBarSize={42}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
};
