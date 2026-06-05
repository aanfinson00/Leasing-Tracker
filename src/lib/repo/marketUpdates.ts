import { supabase } from '../supabase';
import type { MarketUpdate } from '../../types';
import { MarketUpdateSchema } from '../../types';
import { marketUpdateToRow, rowToMarketUpdate, type MarketUpdateRow } from './mappers';

const TABLE = 'market_updates';

export async function listMarketUpdates(): Promise<MarketUpdate[]> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .order('observed_date', { ascending: false, nullsFirst: false });
  if (error) throw error;
  return (data as MarketUpdateRow[])
    .map((r) => {
      const parsed = MarketUpdateSchema.safeParse(rowToMarketUpdate(r));
      if (!parsed.success) {
        console.warn('Dropping unparsable market update row:', r, parsed.error.format());
        return null;
      }
      return parsed.data;
    })
    .filter((u): u is MarketUpdate => u !== null);
}

export async function upsertMarketUpdate(update: MarketUpdate): Promise<void> {
  const { error } = await supabase.from(TABLE).upsert(marketUpdateToRow(update));
  if (error) throw error;
}

export async function deleteMarketUpdate(id: string): Promise<void> {
  const { error } = await supabase.from(TABLE).delete().eq('id', id);
  if (error) throw error;
}

export interface MarketUpdatesRealtimeHandlers {
  onUpsert?: (u: MarketUpdate) => void;
  onDelete?: (id: string) => void;
}

export function subscribeMarketUpdates(
  handlers: MarketUpdatesRealtimeHandlers
): () => void {
  const channel = supabase
    .channel('market-updates-changes')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: TABLE },
      (payload) => {
        if (
          (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') &&
          handlers.onUpsert
        ) {
          const parsed = MarketUpdateSchema.safeParse(
            rowToMarketUpdate(payload.new as MarketUpdateRow)
          );
          if (parsed.success) handlers.onUpsert(parsed.data);
        } else if (payload.eventType === 'DELETE' && handlers.onDelete) {
          const old = payload.old as Partial<MarketUpdateRow>;
          if (old.id) handlers.onDelete(old.id);
        }
      }
    )
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}
