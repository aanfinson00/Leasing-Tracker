import { useMemo, useState } from 'react';
import { Plus, Newspaper, Search, Star, ExternalLink } from 'lucide-react';
import type { MarketUpdate } from '../../types';
import { defaultMarketUpdate } from '../../types';
import { MarketUpdateDrawer } from './MarketUpdateDrawer';

interface MarketViewProps {
  marketUpdates: MarketUpdate[];
  onSave: (u: MarketUpdate) => void;
  onDelete: (id: string) => void;
}

function isHighlighted(u: MarketUpdate): boolean {
  return u.metadata?.icHighlight === true;
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '';
  try {
    return new Date(iso + 'T00:00:00').toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function MarketView({ marketUpdates, onSave, onDelete }: MarketViewProps) {
  const [editing, setEditing] = useState<MarketUpdate | null>(null);
  const [search, setSearch] = useState('');
  const [marketFilter, setMarketFilter] = useState<string>('all');
  const [assetFilter, setAssetFilter] = useState<string>('all');
  const [highlightOnly, setHighlightOnly] = useState(false);

  const markets = useMemo(() => {
    const s = new Set<string>();
    marketUpdates.forEach((u) => { if (u.market) s.add(u.market); });
    return Array.from(s).sort();
  }, [marketUpdates]);

  const assetTypes = useMemo(() => {
    const s = new Set<string>();
    marketUpdates.forEach((u) => { if (u.assetType) s.add(u.assetType); });
    return Array.from(s).sort();
  }, [marketUpdates]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return marketUpdates.filter((u) => {
      if (highlightOnly && !isHighlighted(u)) return false;
      if (marketFilter !== 'all' && u.market !== marketFilter) return false;
      if (assetFilter !== 'all' && u.assetType !== assetFilter) return false;
      if (!q) return true;
      const hay = [
        u.title, u.source, u.observation, u.market, u.submarket, u.assetType,
        ...(u.tags ?? []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [marketUpdates, search, marketFilter, assetFilter, highlightOnly]);

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex items-center gap-3 px-6 py-4 border-b border-border bg-bg-subtle/30">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-fg-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, source, market, tags…"
            className="w-full pl-9 pr-3 py-2 rounded-md border border-border bg-bg text-sm"
          />
        </div>
        <select
          value={marketFilter}
          onChange={(e) => setMarketFilter(e.target.value)}
          className="px-3 py-2 rounded-md border border-border bg-bg text-sm"
        >
          <option value="all">All markets</option>
          {markets.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <select
          value={assetFilter}
          onChange={(e) => setAssetFilter(e.target.value)}
          className="px-3 py-2 rounded-md border border-border bg-bg text-sm"
        >
          <option value="all">All asset types</option>
          {assetTypes.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-fg-muted cursor-pointer">
          <input
            type="checkbox"
            checked={highlightOnly}
            onChange={(e) => setHighlightOnly(e.target.checked)}
          />
          <Star className="size-4" /> Memo-flagged only
        </label>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => setEditing(defaultMarketUpdate())}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-md bg-accent text-bg text-sm font-medium hover:bg-accent/90"
        >
          <Plus className="size-4" /> New observation
        </button>
      </div>

      {/* List */}
      <div className="flex-1 overflow-auto px-6 py-4">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-fg-muted">
            <Newspaper className="size-10 mb-3 opacity-50" />
            <p className="text-sm">
              {marketUpdates.length === 0
                ? 'No market observations yet. Log your first one — cap-rate moves, broker reports, tenant news.'
                : 'No observations match the current filters.'}
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {filtered.map((u) => (
              <li
                key={u.id}
                onClick={() => setEditing(u)}
                className="group flex items-start gap-3 px-4 py-3 rounded-md border border-border bg-bg hover:border-accent/40 hover:bg-accent-tint/30 cursor-pointer transition-colors"
              >
                <Star
                  className={`size-4 mt-0.5 flex-shrink-0 ${isHighlighted(u) ? 'fill-warning text-warning' : 'text-fg-subtle'}`}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-start gap-3">
                    <h3 className="text-sm font-medium text-fg truncate">{u.title}</h3>
                    {u.url && (
                      <a
                        href={u.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="text-fg-muted hover:text-accent"
                      >
                        <ExternalLink className="size-3.5" />
                      </a>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-3 text-xs text-fg-muted">
                    <span>{fmtDate(u.observedDate)}</span>
                    <span className="text-fg-subtle">·</span>
                    <span className="truncate">{u.source}</span>
                    {u.market && (<><span className="text-fg-subtle">·</span><span>{u.market}{u.submarket ? ` › ${u.submarket}` : ''}</span></>)}
                    {u.assetType && (<><span className="text-fg-subtle">·</span><span>{u.assetType}</span></>)}
                  </div>
                  {u.observation && (
                    <p className="mt-1.5 text-sm text-fg-muted line-clamp-2">{u.observation}</p>
                  )}
                  {u.tags.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {u.tags.map((t) => (
                        <span key={t} className="px-1.5 py-0.5 rounded text-xs bg-bg-subtle text-fg-muted border border-border">
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {editing && (
        <MarketUpdateDrawer
          update={editing}
          onSave={(u) => { onSave(u); setEditing(null); }}
          onDelete={(id) => { onDelete(id); setEditing(null); }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
