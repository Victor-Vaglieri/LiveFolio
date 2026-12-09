import React from "react";

export default function StatsChart({
  stats,
}: {
  stats: { source: string; count: number | string }[];
}) {
  const total = stats.reduce((acc, curr) => acc + Number(curr.count), 0);

  if (total === 0) {
    return (
      <div className="p-8 text-center border border-dashed border-vscode-border rounded-lg bg-vscode-sidebar/40 text-sm text-vscode-comment">
        Nenhuma visita registrada até o momento.
      </div>
    );
  }

  const colors = [
    "#3994BC",
    "#73c991",
    "#ffa657",
    "#d2a8ff",
    "#79c0ff",
    "#ff7b72",
    "#56d4dd",
  ];

  let currentPercentage = 0;
  const segments = stats.map((stat, i) => {
    const numericCount = Number(stat.count);
    const percentage = (numericCount / total) * 100;
    const start = currentPercentage;
    const end = currentPercentage + percentage;
    currentPercentage = end;
    const color = colors[i % colors.length];
    return {
      source: stat.source,
      count: numericCount,
      percentage: Math.round(percentage),
      color,
      gradientPart: `${color} ${start}% ${end}%`,
    };
  });

  const conicGradientStr = segments.map((s) => s.gradientPart).join(", ");
  const ariaSummary = `Distribuição de ${total} visitas por origem: ${segments
    .map((s) => `${s.source} ${s.count} (${s.percentage}%)`)
    .join(", ")}.`;

  return (
    <div className="flex flex-col md:flex-row items-center gap-8 bg-vscode-sidebar/80 border border-vscode-border p-6 rounded-lg">
      <div
        role="img"
        aria-label={ariaSummary}
        className="relative w-52 h-52 rounded-full flex items-center justify-center shrink-0"
        style={{ background: `conic-gradient(${conicGradientStr})` }}
      >
        <div className="absolute inset-0 m-auto w-32 h-32 bg-vscode-bg rounded-full flex flex-col items-center justify-center border border-vscode-border">
          <span className="text-3xl font-bold font-mono tabular-nums text-vscode-highlight">
            {total}
          </span>
          <span className="text-xs text-vscode-comment uppercase tracking-wider font-medium mt-1">
            Total de Visitas
          </span>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
        {segments.map((seg) => (
          <div
            key={seg.source}
            className="flex items-center gap-3 p-3.5 bg-vscode-bg rounded-md border border-vscode-border"
          >
            <span
              className="w-3.5 h-3.5 rounded-full shrink-0"
              style={{ backgroundColor: seg.color }}
              aria-hidden="true"
            />
            <div className="flex-1 flex justify-between items-baseline gap-2 min-w-0">
              <span className="text-sm font-medium text-vscode-text truncate">
                {seg.source}
              </span>
              <span className="text-sm font-mono tabular-nums shrink-0">
                <strong className="font-semibold text-vscode-highlight">{seg.count}</strong>
                <span className="text-xs text-vscode-comment ml-1.5">({seg.percentage}%)</span>
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
