import React from 'react';

interface CareerYearMonthHeaderProps {
  ym: string;
  count: number;
}

export const CareerYearMonthHeader: React.FC<CareerYearMonthHeaderProps> = ({ ym, count }) => {
  const [year, month] = ym.split('-');
  
  return (
    <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-md py-4 mb-4 border-b">
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-bold">{year}年{month}月</span>
        <span className="text-muted-foreground text-sm">{count} 条事件</span>
      </div>
    </div>
  );
};
