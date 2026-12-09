import React from "react";
import { Globe, Users, MonitorSmartphone, Navigation } from "lucide-react";

interface AdvancedStatsProps {
  totalVisits: number | string;
  uniqueVisitors: number | string;
  topPaths: { path: string; count: number | string }[];
  topLocations: { country: string; state?: string; count: number | string }[];
  devices: Record<string, number>;
  browsers: Record<string, number>;
  os: Record<string, number>;
}

export default function AdvancedStats({
  totalVisits,
  uniqueVisitors,
  topPaths,
  topLocations,
  devices,
  browsers,
  os,
}: AdvancedStatsProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      {/* Visão Geral */}
      <div className="p-5 bg-vscode-sidebar/80 border border-vscode-border rounded-lg">
        <h3 className="text-xs font-semibold text-vscode-comment uppercase tracking-wider flex items-center gap-2 mb-4">
          <Users size={15} className="text-vscode-highlight" aria-hidden="true" />
          Visão Geral
        </h3>
        <div className="space-y-4">
          <div className="flex justify-between items-baseline border-b border-vscode-border pb-3">
            <span className="text-sm text-vscode-text/90 font-medium">Total de Visualizações</span>
            <span className="text-2xl font-bold font-mono tabular-nums text-vscode-highlight">
              {totalVisits}
            </span>
          </div>
          <div className="flex justify-between items-baseline border-b border-vscode-border pb-3">
            <span className="text-sm text-vscode-text/90 font-medium">Visitantes Únicos (IPs)</span>
            <span className="text-2xl font-bold font-mono tabular-nums text-vscode-success">
              {uniqueVisitors}
            </span>
          </div>
        </div>
      </div>

      {/* Páginas Mais Acessadas */}
      <div className="p-5 bg-vscode-sidebar/80 border border-vscode-border rounded-lg">
        <h3 className="text-xs font-semibold text-vscode-comment uppercase tracking-wider flex items-center gap-2 mb-4">
          <Navigation size={15} className="text-vscode-highlight" aria-hidden="true" />
          Páginas Mais Acessadas
        </h3>
        <div className="space-y-2.5">
          {topPaths.length > 0 ? (
            topPaths.map((p, i) => (
              <div
                key={`${p.path}-${i}`}
                className="flex justify-between items-center gap-3 text-sm bg-vscode-bg px-3 py-2 rounded-md border border-vscode-border"
              >
                <span className="font-mono text-xs text-vscode-string truncate">{p.path}</span>
                <span className="font-mono tabular-nums font-semibold text-vscode-text shrink-0">
                  {p.count}{" "}
                  <span className="text-xs text-vscode-comment font-normal">acessos</span>
                </span>
              </div>
            ))
          ) : (
            <p className="text-xs text-vscode-comment italic">Sem dados registrados.</p>
          )}
        </div>
      </div>

      {/* Regiões Principais */}
      <div className="p-5 bg-vscode-sidebar/80 border border-vscode-border rounded-lg">
        <h3 className="text-xs font-semibold text-vscode-comment uppercase tracking-wider flex items-center gap-2 mb-4">
          <Globe size={15} className="text-vscode-highlight" aria-hidden="true" />
          Regiões Principais
        </h3>
        <div className="space-y-2.5">
          {topLocations.length > 0 ? (
            topLocations.map((loc, i) => (
              <div
                key={`${loc.country}-${loc.state || ""}-${i}`}
                className="flex justify-between items-center gap-3 text-sm bg-vscode-bg px-3 py-2 rounded-md border border-vscode-border"
              >
                <span className="truncate font-medium text-vscode-text">
                  {loc.country === "Local"
                    ? "Rede Local"
                    : loc.state
                    ? `${loc.state}, ${loc.country}`
                    : loc.country}
                </span>
                <span className="font-mono tabular-nums font-semibold text-vscode-highlight shrink-0">
                  {loc.count}
                </span>
              </div>
            ))
          ) : (
            <p className="text-xs text-vscode-comment italic">Sem dados registrados.</p>
          )}
        </div>
      </div>

      {/* Ambiente Técnico */}
      <div className="col-span-1 md:col-span-2 lg:col-span-3 p-5 bg-vscode-sidebar/80 border border-vscode-border rounded-lg">
        <h3 className="text-xs font-semibold text-vscode-comment uppercase tracking-wider flex items-center gap-2 mb-5">
          <MonitorSmartphone size={15} className="text-vscode-highlight" aria-hidden="true" />
          Ambiente Técnico
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-vscode-comment uppercase tracking-wider border-b border-vscode-border pb-2">
              Dispositivos
            </h4>
            <div className="space-y-2">
              {Object.entries(devices).map(([name, count]) => (
                <div
                  key={name}
                  className="flex justify-between items-center text-sm bg-vscode-bg px-3 py-2 rounded-md border border-vscode-border/60"
                >
                  <span className="font-medium text-vscode-text">{name}</span>
                  <span className="font-mono tabular-nums font-semibold text-vscode-text">
                    {String(count)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-vscode-comment uppercase tracking-wider border-b border-vscode-border pb-2">
              Sistemas Operacionais
            </h4>
            <div className="space-y-2">
              {Object.entries(os)
                .sort((a, b) => Number(b[1]) - Number(a[1]))
                .filter(([, count]) => Number(count) > 0)
                .map(([name, count]) => (
                  <div
                    key={name}
                    className="flex justify-between items-center text-sm bg-vscode-bg px-3 py-2 rounded-md border border-vscode-border/60"
                  >
                    <span className="font-medium text-vscode-text">{name}</span>
                    <span className="font-mono tabular-nums font-semibold text-vscode-highlight">
                      {String(count)}
                    </span>
                  </div>
                ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-vscode-comment uppercase tracking-wider border-b border-vscode-border pb-2">
              Navegadores
            </h4>
            <div className="space-y-2">
              {Object.entries(browsers)
                .sort((a, b) => Number(b[1]) - Number(a[1]))
                .filter(([, count]) => Number(count) > 0)
                .map(([name, count]) => (
                  <div
                    key={name}
                    className="flex justify-between items-center text-sm bg-vscode-bg px-3 py-2 rounded-md border border-vscode-border/60"
                  >
                    <span className="font-medium text-vscode-text">{name}</span>
                    <span className="font-mono tabular-nums font-semibold text-vscode-icon-stats">
                      {String(count)}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
