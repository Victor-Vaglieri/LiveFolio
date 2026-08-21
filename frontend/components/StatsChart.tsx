import React from 'react';

export default function StatsChart({ stats }: { stats: { source: string; count: number | string }[] }) {
  const total = stats.reduce((acc, curr) => acc + Number(curr.count), 0);
  
  if (total === 0) return null;

  // Modern vibrant colors
  const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6'];
  
  let currentPercentage = 0;
  const conicGradientStr = stats.map((stat, i) => {
    const percentage = (Number(stat.count) / total) * 100;
    const start = currentPercentage;
    const end = currentPercentage + percentage;
    currentPercentage = end;
    return `${colors[i % colors.length]} ${start}% ${end}%`;
  }).join(', ');

  return (
    <div className="flex flex-col md:flex-row items-center gap-10 bg-vscode-sidebar/10 border border-vscode-border p-8 rounded-xl shadow-lg">
      <div className="relative w-56 h-56 rounded-full shadow-[0_0_15px_rgba(0,0,0,0.5)] flex items-center justify-center shrink-0"
           style={{ background: `conic-gradient(${conicGradientStr})` }}>
        {/* Inner hole for doughnut effect */}
        <div className="absolute inset-0 m-auto w-36 h-36 bg-[#1e1e1e] rounded-full flex flex-col items-center justify-center shadow-[inset_0_4px_10px_rgba(0,0,0,0.6)]">
          <span className="text-4xl font-black text-vscode-highlight drop-shadow-md">{total}</span>
          <span className="text-[10px] text-vscode-comment uppercase tracking-widest font-bold mt-1">Total Visits</span>
        </div>
      </div>
      
      <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
        {stats.map((stat, i) => (
          <div key={stat.source} className="flex items-center gap-4 p-4 bg-vscode-sidebar/20 rounded-xl border border-vscode-border hover:bg-vscode-sidebar/40 hover:scale-[1.02] transition-all cursor-default shadow-sm">
            <div className="w-5 h-5 rounded-full shadow-md shrink-0 border border-black/20" style={{ backgroundColor: colors[i % colors.length] }} />
            <div className="flex-1 flex justify-between items-center">
              <span className="text-sm font-bold text-vscode-text uppercase tracking-wider">{stat.source}</span>
              <span className="text-xl font-black text-vscode-highlight">{stat.count}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
