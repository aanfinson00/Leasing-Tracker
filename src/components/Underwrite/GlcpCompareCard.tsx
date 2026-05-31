import { useMemo } from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import type { Deal, UwAssumption } from '../../types';

interface GlcpCompareCardProps {
  /** The deal currently open in the Lease Calculator. */
  deal: Deal;
  /** All loaded UW assumption rows (any set; the card filters to 2H25 Reval UW). */
  uwAssumptions: UwAssumption[];
}

/**
 * Side-by-side comparison panel that shows the prospect deal's terms
 * next to the matching 2H25 Reval UW (GLCP) assumption row.
 *
 * Match strategy (best-effort):
 *   1. By project_uuid — most reliable
 *   2. By project_code (deal.dealId === uwAssumption.projectNameRaw normalized)
 *
 * When multiple GLCP rows match the project, we pick the first one
 * (which typically corresponds to the leading tenant in that project).
 * A future enhancement would let the user pick which GLCP row to compare.
 *
 * Renders nothing when no match — avoids cluttering the calculator for
 * projects without GLCP coverage.
 */
export function GlcpCompareCard({ deal, uwAssumptions }: GlcpCompareCardProps) {
  const match = useMemo(() => {
    const set = uwAssumptions.filter((u) => u.assumptionSet === '2H25 Reval UW');
    if (set.length === 0) return null;

    // 1. Exact space match — deal targets a specific space, GLCP row linked
    //    to that same space. Highest fidelity, used when both ends know
    //    about the same Space row.
    if (deal.targetSpaceUuid) {
      const bySpace = set.find((u) => u.spaceUuid === deal.targetSpaceUuid);
      if (bySpace) return bySpace;
    }

    // 2. Project match — among rows for the same project, prefer the one
    //    whose lease_sf is closest to the deal's target SF (better
    //    apples-to-apples than just picking the first row).
    const dealSF = deal.maxSF ?? deal.minSF ?? null;
    if (deal.projectUuid) {
      const inProject = set.filter((u) => u.projectUuid === deal.projectUuid);
      if (inProject.length > 0) {
        if (dealSF != null) {
          let best = inProject[0];
          let bestDelta = Math.abs((best.leaseSF ?? 0) - dealSF);
          for (const u of inProject.slice(1)) {
            const d = Math.abs((u.leaseSF ?? 0) - dealSF);
            if (d < bestDelta) { best = u; bestDelta = d; }
          }
          return best;
        }
        return inProject[0];
      }
    }

    // 3. Normalized name match (deal.dealId text vs project_name_raw)
    if (deal.dealId) {
      const normDealId = deal.dealId.toLowerCase().trim();
      const byCode = set.find(
        (u) => u.projectNameRaw && u.projectNameRaw.toLowerCase().includes(normDealId)
      );
      if (byCode) return byCode;
    }

    // 4. Deal name fuzzy
    if (deal.dealName) {
      const normName = deal.dealName.toLowerCase().replace(/[^a-z0-9]/g, '');
      const byName = set.find((u) => {
        if (!u.projectNameRaw) return false;
        const n = u.projectNameRaw.toLowerCase().replace(/[^a-z0-9]/g, '');
        return n === normName || n.startsWith(normName.slice(0, 8)) || normName.startsWith(n.slice(0, 8));
      });
      if (byName) return byName;
    }
    return null;
  }, [deal, uwAssumptions]);

  if (!match) return null;

  // Build comparison rows. Each row: label, prospect value, GLCP value, formatter, isBetterIfHigher flag.
  type Row = {
    label: string;
    prospect: number | null | undefined;
    glcp: number | null | undefined;
    format: (n: number | null | undefined) => string;
    higherIsBetter: boolean;
  };
  const $psf = (n: number | null | undefined) => (n == null ? '–' : `$${n.toFixed(2)}/SF`);
  const months = (n: number | null | undefined) => (n == null ? '–' : `${n} mo`);
  const pct = (n: number | null | undefined) => (n == null ? '–' : `${(n * 100).toFixed(2)}%`);
  const sf = (n: number | null | undefined) => (n == null ? '–' : `${Math.round(n).toLocaleString()} SF`);
  const rows: Row[] = [
    { label: 'Trended rent ($/SF)', prospect: deal.targetRent, glcp: match.trendedRentPSF, format: $psf, higherIsBetter: true },
    { label: 'Lease term', prospect: deal.proposedTermMonths, glcp: match.leaseTermMonths, format: months, higherIsBetter: true },
    { label: 'Free rent', prospect: deal.freeRentMonths, glcp: match.freeRentMonths, format: months, higherIsBetter: false },
    { label: 'TIs ($/SF)', prospect: deal.tiPerSF, glcp: match.tisPSF, format: $psf, higherIsBetter: false },
    { label: 'LCs (%)', prospect: null, glcp: match.lcsPct, format: pct, higherIsBetter: false },
    { label: 'Rent escalations', prospect: null, glcp: match.rentEscalationsPct, format: pct, higherIsBetter: true },
    { label: 'Lease SF', prospect: deal.maxSF ?? deal.minSF, glcp: match.leaseSF, format: sf, higherIsBetter: true },
  ];

  function deltaCls(row: Row): { text: string; icon: 'up' | 'down' | 'neutral'; cls: string } {
    const a = row.prospect;
    const b = row.glcp;
    if (a == null || b == null) return { text: '–', icon: 'neutral', cls: 'text-fg-subtle' };
    if (a === b) return { text: '0', icon: 'neutral', cls: 'text-fg-subtle' };
    const diff = a - b;
    const better = row.higherIsBetter ? diff > 0 : diff < 0;
    const cls = better ? 'text-success' : 'text-danger';
    const icon: 'up' | 'down' | 'neutral' = diff > 0 ? 'up' : 'down';
    const sign = diff > 0 ? '+' : '';
    return { text: `${sign}${diff.toFixed(2)}`, icon, cls };
  }

  return (
    <div className="rounded-2xl border border-border bg-bg-elevated p-4 shadow-soft">
      <div className="flex items-baseline justify-between gap-3 mb-3 flex-wrap">
        <div>
          <div className="text-xs font-medium text-fg-muted uppercase tracking-wide">
            2H25 Reval UW comparison
          </div>
          <div className="text-sm text-fg mt-0.5">
            <span className="font-semibold">{match.projectNameRaw}</span>
            {match.tenantName && <span className="text-fg-muted"> · {match.tenantName}</span>}
            {match.code && (
              <span className="text-fg-subtle font-mono ml-2 text-[11px]">{match.code}</span>
            )}
          </div>
        </div>
        <div className="text-[11px] text-fg-subtle">
          Match by {
            (deal.targetSpaceUuid && match.spaceUuid === deal.targetSpaceUuid)
              ? 'space'
              : (deal.projectUuid && match.projectUuid === deal.projectUuid)
                ? 'project'
                : 'name'
          }
        </div>
      </div>

      <table className="w-full text-xs">
        <thead>
          <tr className="text-fg-muted">
            <th className="text-left font-medium pb-1.5">Metric</th>
            <th className="text-right font-medium pb-1.5">Prospect</th>
            <th className="text-right font-medium pb-1.5">2H25 Reval</th>
            <th className="text-right font-medium pb-1.5 w-16">Δ</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const d = deltaCls(row);
            return (
              <tr key={row.label} className="border-t border-border/40">
                <td className="py-1.5 text-fg-muted">{row.label}</td>
                <td className="py-1.5 text-right tabular-nums text-fg">{row.format(row.prospect)}</td>
                <td className="py-1.5 text-right tabular-nums text-fg-muted">{row.format(row.glcp)}</td>
                <td className={`py-1.5 text-right tabular-nums ${d.cls}`}>
                  <span className="inline-flex items-center gap-1 justify-end">
                    {d.icon === 'up' && <TrendingUp size={10} />}
                    {d.icon === 'down' && <TrendingDown size={10} />}
                    {d.icon === 'neutral' && <Minus size={10} />}
                    {d.text}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="text-[10px] text-fg-subtle mt-3">
        Green = prospect better than 2H25 Reval; red = worse. &quot;Better&quot; depends on the metric
        (higher rent = better; lower free rent / TIs = better).
      </div>
    </div>
  );
}
