import React from 'react';
import { Globe, Users, TrendingUp, MonitorSmartphone, Compass, Navigation } from 'lucide-react';

export default function AdvancedStats({ 
  totalVisits,
  uniqueVisitors,
  topPaths,
  topLocations,
  devices,
  browsers,
  os
}: any) {
  
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {/* Overview Card */}
      <div className="p-6 bg-vscode-sidebar/10 border border-vscode-border rounded-xl shadow-lg hover:shadow-vscode-highlight/5 transition-shadow">
        <h3 className="text-sm font-bold text-vscode-comment uppercase tracking-widest flex items-center gap-2 mb-4">
          <Users size={16} /> Overview
        </h3>
        <div className="space-y-4">
          <div className="flex justify-between items-end border-b border-vscode-border/50 pb-2">
            <span className="text-vscode-text/80 font-medium">Total Page Views</span>
            <span className="text-3xl font-black text-vscode-highlight">{totalVisits}</span>
          </div>
          <div className="flex justify-between items-end border-b border-vscode-border/50 pb-2">
            <span className="text-vscode-text/80 font-medium">Unique Visitors (IPs)</span>
            <span className="text-3xl font-black text-vscode-success">{uniqueVisitors}</span>
          </div>
        </div>
      </div>

      {/* Top Paths */}
      <div className="p-6 bg-vscode-sidebar/10 border border-vscode-border rounded-xl shadow-lg hover:shadow-vscode-highlight/5 transition-shadow">
        <h3 className="text-sm font-bold text-vscode-comment uppercase tracking-widest flex items-center gap-2 mb-4">
          <Navigation size={16} /> Top Pages
        </h3>
        <div className="space-y-3">
          {topPaths.length > 0 ? topPaths.map((p: any, i: number) => (
            <div key={i} className="flex justify-between items-center text-sm bg-vscode-sidebar/20 p-2 rounded border border-vscode-border/50">
              <span className="font-mono text-vscode-string truncate max-w-[150px]">{p.path}</span>
              <span className="font-bold text-lg">{p.count} <span className="text-[10px] text-vscode-comment font-normal uppercase tracking-widest">views</span></span>
            </div>
          )) : <span className="text-xs text-vscode-comment italic">No data</span>}
        </div>
      </div>

      {/* Top Locations */}
      <div className="p-6 bg-vscode-sidebar/10 border border-vscode-border rounded-xl shadow-lg hover:shadow-vscode-highlight/5 transition-shadow">
        <h3 className="text-sm font-bold text-vscode-comment uppercase tracking-widest flex items-center gap-2 mb-4">
          <Globe size={16} /> Top Regions
        </h3>
        <div className="space-y-3">
          {topLocations.length > 0 ? topLocations.map((loc: any, i: number) => (
            <div key={i} className="flex justify-between items-center text-sm bg-vscode-sidebar/20 p-2 rounded border border-vscode-border/50">
              <span className="truncate max-w-[180px] font-medium text-vscode-text/90">{loc.country === 'Local' ? 'Local Network' : loc.state ? `${loc.state}, ${loc.country}` : loc.country}</span>
              <span className="font-bold text-lg text-vscode-highlight">{loc.count}</span>
            </div>
          )) : <span className="text-xs text-vscode-comment italic">No data</span>}
        </div>
      </div>

      {/* Devices & Browsers */}
      <div className="col-span-1 md:col-span-2 lg:col-span-3 p-6 bg-vscode-sidebar/10 border border-vscode-border rounded-xl shadow-lg">
        <h3 className="text-sm font-bold text-vscode-comment uppercase tracking-widest flex items-center gap-2 mb-6">
          <MonitorSmartphone size={16} /> Tech Environment
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-8">
           {/* Devices */}
           <div className="space-y-3">
             <h4 className="text-[11px] font-bold text-vscode-comment/80 uppercase tracking-widest border-b border-vscode-border pb-2">Device Types</h4>
             <div className="space-y-2">
                {Object.entries(devices).map(([name, count]) => (
                  <div key={name} className="flex justify-between items-center text-sm bg-vscode-bg/50 p-2 rounded">
                    <span className="font-medium">{name}</span>
                    <span className="font-black text-vscode-text">{String(count)}</span>
                  </div>
                ))}
             </div>
           </div>

           {/* OS */}
           <div className="space-y-3">
             <h4 className="text-[11px] font-bold text-vscode-comment/80 uppercase tracking-widest border-b border-vscode-border pb-2">Operating Systems</h4>
             <div className="space-y-2">
                {Object.entries(os).sort((a, b) => Number(b[1]) - Number(a[1])).filter(([_, count]) => Number(count) > 0).map(([name, count]) => (
                  <div key={name} className="flex justify-between items-center text-sm bg-vscode-bg/50 p-2 rounded">
                    <span className="font-medium">{name}</span>
                    <span className="font-black text-blue-400">{String(count)}</span>
                  </div>
                ))}
             </div>
           </div>

           {/* Browsers */}
           <div className="space-y-3">
             <h4 className="text-[11px] font-bold text-vscode-comment/80 uppercase tracking-widest border-b border-vscode-border pb-2">Browsers</h4>
             <div className="space-y-2">
                {Object.entries(browsers).sort((a, b) => Number(b[1]) - Number(a[1])).filter(([_, count]) => Number(count) > 0).map(([name, count]) => (
                  <div key={name} className="flex justify-between items-center text-sm bg-vscode-bg/50 p-2 rounded">
                    <span className="font-medium">{name}</span>
                    <span className="font-black text-orange-400">{String(count)}</span>
                  </div>
                ))}
             </div>
           </div>
        </div>
      </div>
    </div>
  );
}
