import { useMemo, useState, useRef, useEffect } from 'react';
import { LineChart, Search } from 'lucide-react';
import type { Deal, UwAssumption } from '../../types';

interface Props {
  deal: Deal;
  uwAssumptions: UwAssumption[];
  /** Called with the chosen UW row → caller builds a Scenario from it. */
  onPick: (uw: UwAssumption) => void;
  disabled?: boolean;
}

/**
 * Button that opens a small popover picker of GLCP / 2H25 Reval UW rows.
 * Filters to the current deal's project by default; user can search across
 * all rows.
 *
 * Picking a row fires onPick — the parent is responsible for building a
 * Scenario from the UwAssumption fields and adding it to the scenario list.
 *
 * Display label = "{Project} · Bldg {N} S{NN} · {Tenant}". The raw GLCP
 * code (e.g. "WhisperPha-1-01") is intentionally NOT shown — it's a
 * source-of-truth natural key, not a user-facing identifier.
 */
export function AddFromGlcpButton({ deal, uwAssumptions, onPick, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const rows = useMemo(() => {
    const all = uwAssumptions.filter((u) => u.assumptionSet === '2H25 Reval UW');
    const inProject = deal.projectUuid
      ? all.filter((u) => u.projectUuid === deal.projectUuid)
      : [];
    const base = (!showAll && inProject.length > 0) ? inProject : all;
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter((u) =>
      (u.tenantName ?? '').toLowerCase().includes(q) ||
      (u.projectNameRaw ?? '').toLowerCase().includes(q) ||
      (u.buildingCode ?? '').toLowerCase().includes(q)
    );
  }, [uwAssumptions, deal.projectUuid, query, showAll]);

  const formatLabel = (u: UwAssumption): string => {
    const parts: string[] = [];
    if (u.projectNameRaw) parts.push(u.projectNameRaw);
    const bldgSuite = [
      u.buildingCode ? `Bldg ${u.buildingCode}` : null,
      u.suiteCode ? `S${u.suiteCode}` : null,
    ].filter(Boolean).join(' ');
    if (bldgSuite) parts.push(bldgSuite);
    if (u.tenantName) parts.push(u.tenantName);
    return parts.join(' · ');
  };

  const formatTerms = (u: UwAssumption): string => {
    const bits: string[] = [];
    if (u.trendedRentPSF != null) bits.push(`$${u.trendedRentPSF.toFixed(2)}/SF`);
    if (u.leaseTermMonths != null) bits.push(`${u.leaseTermMonths}mo`);
    if (u.leaseSF != null) bits.push(`${Math.round(u.leaseSF).toLocaleString()} SF`);
    if (u.status) bits.push(u.status);
    return bits.join(' · ');
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={disabled || uwAssumptions.length === 0}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-fg-muted bg-bg-elevated border border-border hover:bg-bg-hover transition-colors disabled:opacity-40"
        title="Load a 2H25 Reval UW row as a comparison scenario"
      >
        <LineChart size={13} strokeWidth={2.25} />
        + from Reval UW
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[420px] rounded-2xl bg-bg-elevated shadow-xl border border-border overflow-hidden">
          <div className="p-3 border-b border-border">
            <div className="flex items-center justify-between mb-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-fg-muted">
                Reval UW (2H25)
              </div>
              <label className="flex items-center gap-1.5 text-[10px] text-fg-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={showAll}
                  onChange={(e) => setShowAll(e.target.checked)}
                  className="rounded"
                />
                All projects
              </label>
            </div>
            <div className="relative">
              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-subtle" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by tenant / project / building"
                className="w-full pl-7 pr-3 py-1.5 bg-bg rounded-lg text-xs text-fg placeholder:text-fg-subtle focus:outline-none focus:ring-1 focus:ring-accent"
                autoFocus
              />
            </div>
          </div>
          <div className="max-h-72 overflow-y-auto">
            {rows.length === 0 ? (
              <div className="p-4 text-xs text-fg-subtle text-center">
                No matching Reval UW rows.
                {!showAll && uwAssumptions.length > 0 && (
                  <div className="mt-1 text-[10px]">Try &quot;All projects&quot;.</div>
                )}
              </div>
            ) : (
              rows.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    onPick(u);
                    setOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 border-b border-border/40 hover:bg-bg-hover transition-colors"
                >
                  <div className="text-xs text-fg font-medium truncate">
                    {formatLabel(u)}
                  </div>
                  <div className="text-[10px] text-fg-subtle tabular-nums mt-0.5">
                    {formatTerms(u)}
                  </div>
                </button>
              ))
            )}
          </div>
          <div className="px-3 py-2 border-t border-border bg-bg text-[10px] text-fg-subtle">
            Picking a row creates a new scenario you can set as A or B.
          </div>
        </div>
      )}
    </div>
  );
}
