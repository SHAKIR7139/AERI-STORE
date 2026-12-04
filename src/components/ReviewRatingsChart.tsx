import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from 'recharts';
import { Star } from 'lucide-react';
import { ProductReview } from '../types';

interface ReviewRatingsChartProps {
  reviews: ProductReview[];
  averageRating: number;
  selectedStarFilter: number | null;
  onSelectStarFilter: (star: number | null) => void;
}

interface RatingBreakdownDatum {
  star: number;
  label: string;
  count: number;
  percentage: number;
  summary: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: RatingBreakdownDatum }>;
}

const RatingChartTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  return (
    <div className="bg-slate-900 text-white text-[11px] font-semibold px-3 py-2 rounded-xl shadow-lg border border-slate-700 tabular-nums">
      <p className="font-bold text-amber-300">
        {item.star} {item.star === 1 ? 'Star' : 'Stars'}
      </p>
      <p className="mt-0.5">
        {item.count} {item.count === 1 ? 'review' : 'reviews'} ({item.percentage}%)
      </p>
    </div>
  );
};

export const ReviewRatingsChart: React.FC<ReviewRatingsChartProps> = ({
  reviews,
  averageRating,
  selectedStarFilter,
  onSelectStarFilter,
}) => {
  const totalReviews = reviews.length;

  const breakdown = useMemo<RatingBreakdownDatum[]>(() => {
    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    for (const review of reviews) {
      const clamped = Math.min(5, Math.max(1, Math.round(Number(review.rating || 0))));
      counts[clamped] = (counts[clamped] || 0) + 1;
    }

    return [5, 4, 3, 2, 1].map((star) => {
      const count = counts[star] || 0;
      const percentage = totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;
      return {
        star,
        label: `${star} ★`,
        count,
        percentage,
        summary: `${count} (${percentage}%)`,
      };
    });
  }, [reviews, totalReviews]);

  const handleBarClick = (data: unknown) => {
    const item = (data as { payload?: RatingBreakdownDatum } | RatingBreakdownDatum | undefined);
    const star = item && 'payload' in item && item.payload ? item.payload.star : (item as RatingBreakdownDatum | undefined)?.star;
    if (!star) return;
    onSelectStarFilter(selectedStarFilter === star ? null : star);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-bold text-slate-800">Rating Breakdown</span>
        {selectedStarFilter !== null && (
          <button
            type="button"
            onClick={() => onSelectStarFilter(null)}
            className="text-[11px] font-bold text-indigo-600 hover:text-indigo-700 hover:underline"
          >
            Showing {selectedStarFilter}-star reviews &middot; Reset filter
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
        {/* Overall Average Summary */}
        <div className="sm:col-span-4 flex sm:flex-col items-center sm:items-start justify-between sm:justify-center gap-2 sm:border-r sm:border-slate-100 sm:pr-4">
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl font-black text-slate-900 tabular-nums leading-none">
                {totalReviews > 0 ? averageRating.toFixed(1) : '0.0'}
              </span>
              <span className="text-xs font-bold text-slate-400 tabular-nums">/ 5</span>
            </div>
            <div className="flex items-center gap-0.5 mt-1.5" aria-hidden="true">
              {[1, 2, 3, 4, 5].map((starVal) => (
                <Star
                  key={starVal}
                  className={`w-3.5 h-3.5 ${
                    totalReviews > 0 && starVal <= Math.round(averageRating)
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-slate-200'
                  }`}
                />
              ))}
            </div>
          </div>
          <p className="text-[11px] text-slate-500 font-medium tabular-nums">
            {totalReviews > 0
              ? `Based on ${totalReviews} ${totalReviews === 1 ? 'review' : 'reviews'}`
              : 'No customer ratings yet'}
          </p>
        </div>

        {/* Recharts Horizontal Bar Visualization */}
        <div className="sm:col-span-8 h-[152px] w-full min-w-0" aria-label="Review rating distribution chart">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={breakdown}
              layout="vertical"
              margin={{ top: 4, right: 64, left: 0, bottom: 4 }}
              barCategoryGap={6}
            >
              <XAxis type="number" domain={[0, 100]} hide />
              <YAxis
                type="category"
                dataKey="label"
                width={38}
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#334155', fontSize: 11, fontWeight: 700 }}
              />
              <Tooltip
                cursor={{ fill: 'rgba(79, 70, 229, 0.06)' }}
                content={<RatingChartTooltip />}
              />
              <Bar
                dataKey="percentage"
                barSize={12}
                radius={[6, 6, 6, 6]}
                isAnimationActive={false}
                onClick={handleBarClick}
                className="cursor-pointer"
                background={(bgProps: {
                  x?: number;
                  y?: number;
                  width?: number;
                  height?: number;
                  index?: number;
                }) => {
                  const x = bgProps.x ?? 0;
                  const y = bgProps.y ?? 0;
                  const width = bgProps.width ?? 0;
                  const height = bgProps.height ?? 12;
                  const datum =
                    typeof bgProps.index === 'number' ? breakdown[bgProps.index] : undefined;
                  return (
                    <g>
                      <rect
                        x={x}
                        y={y}
                        width={width}
                        height={height}
                        rx={6}
                        ry={6}
                        fill="#F1F5F9"
                      />
                      {datum && (
                        <text
                          x={x + width + 8}
                          y={y + height / 2 + 4}
                          fill="#475569"
                          fontSize={11}
                          fontWeight={700}
                          style={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          {datum.summary}
                        </text>
                      )}
                    </g>
                  );
                }}
              >
                {breakdown.map((entry) => {
                  const isFiltered = selectedStarFilter === entry.star;
                  const fill = isFiltered
                    ? '#4F46E5'
                    : entry.count > 0
                    ? '#F59E0B'
                    : '#E2E8F0';
                  return <Cell key={`star-cell-${entry.star}`} fill={fill} />;
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {totalReviews > 0 && (
        <p className="text-[11px] text-slate-400">
          Tip: Click any bar to filter reviews by star rating.
        </p>
      )}
    </div>
  );
};
