import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Trash2, X, Star } from 'lucide-react';
import type { MarketUpdate } from '../../types';

interface MarketUpdateDrawerProps {
  update: MarketUpdate;
  onSave: (u: MarketUpdate) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

interface FormValues {
  source: string;
  observedDate: string;
  title: string;
  observation: string;
  market: string;
  submarket: string;
  assetType: string;
  url: string;
  attachmentLink: string;
  tagsText: string;
  icNote: string;
}

function parseStr(v: string): string | null {
  const t = v.trim();
  return t === '' ? null : t;
}

export function MarketUpdateDrawer({ update, onSave, onDelete, onClose }: MarketUpdateDrawerProps) {
  const [icHighlight, setIcHighlight] = useState<boolean>(update.metadata?.icHighlight === true);
  const initialIcNote = typeof update.metadata?.icNote === 'string' ? (update.metadata.icNote as string) : '';

  const { register, handleSubmit, reset } = useForm<FormValues>({
    defaultValues: {
      source: update.source,
      observedDate: update.observedDate,
      title: update.title,
      observation: update.observation ?? '',
      market: update.market ?? '',
      submarket: update.submarket ?? '',
      assetType: update.assetType ?? '',
      url: update.url ?? '',
      attachmentLink: update.attachmentLink ?? '',
      tagsText: update.tags.join(', '),
      icNote: initialIcNote,
    },
  });

  useEffect(() => {
    reset({
      source: update.source,
      observedDate: update.observedDate,
      title: update.title,
      observation: update.observation ?? '',
      market: update.market ?? '',
      submarket: update.submarket ?? '',
      assetType: update.assetType ?? '',
      url: update.url ?? '',
      attachmentLink: update.attachmentLink ?? '',
      tagsText: update.tags.join(', '),
      icNote: typeof update.metadata?.icNote === 'string' ? (update.metadata.icNote as string) : '',
    });
    setIcHighlight(update.metadata?.icHighlight === true);
  }, [update, reset]);

  const onSubmit = (v: FormValues) => {
    const tags = v.tagsText
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    const metadata: Record<string, unknown> = { ...(update.metadata ?? {}) };
    metadata.icHighlight = icHighlight;
    const noteTrimmed = v.icNote.trim();
    if (noteTrimmed) metadata.icNote = noteTrimmed;
    else delete metadata.icNote;

    const updated: MarketUpdate = {
      id: update.id,
      source: v.source.trim(),
      observedDate: v.observedDate,
      title: v.title.trim(),
      observation: parseStr(v.observation),
      market: parseStr(v.market),
      submarket: parseStr(v.submarket),
      assetType: parseStr(v.assetType),
      url: parseStr(v.url),
      attachmentLink: parseStr(v.attachmentLink),
      tags,
      metadata,
      createdAt: update.createdAt,
      updatedAt: new Date().toISOString(),
    };
    onSave(updated);
  };

  const handleDelete = () => {
    const label = update.title || 'this observation';
    if (confirm(`Delete ${label}?`)) onDelete(update.id);
  };

  const isNew = !update.source && !update.title;

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="flex-1 bg-fg/30 backdrop-blur-[2px]" onClick={onClose} />
      <div className="w-full max-w-2xl bg-bg shadow-lift overflow-y-auto">
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col h-full">
          <div className="sticky top-0 bg-bg/90 backdrop-blur-md border-b border-border px-7 py-5 z-10 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-fg">
                {isNew ? 'New market observation' : update.title || 'Market observation'}
              </h2>
              <p className="text-xs text-fg-muted mt-0.5">
                {isNew ? 'Log one discrete fact — rate move, news item, report highlight.' : update.source}
              </p>
            </div>
            <button type="button" onClick={onClose} className="text-fg-muted hover:text-fg p-1">
              <X className="size-5" />
            </button>
          </div>

          <div className="flex-1 px-7 py-6 space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <Field label="Title" required>
                <input
                  {...register('title', { required: true })}
                  placeholder="e.g. Industrial cap rates +25bps Q1 2026"
                  className="w-full px-3 py-2 rounded-md border border-border bg-bg text-sm"
                />
              </Field>
              <Field label="Observed date" required>
                <input
                  type="date"
                  {...register('observedDate', { required: true })}
                  className="w-full px-3 py-2 rounded-md border border-border bg-bg text-sm"
                />
              </Field>
              <Field label="Source" required>
                <input
                  {...register('source', { required: true })}
                  placeholder='e.g. "CBRE Q1 2026 Industrial" or "Broker call · J. Smith"'
                  className="w-full px-3 py-2 rounded-md border border-border bg-bg text-sm"
                />
              </Field>
              <Field label="Asset type">
                <input
                  {...register('assetType')}
                  placeholder="Industrial NN, Office, Retail…"
                  className="w-full px-3 py-2 rounded-md border border-border bg-bg text-sm"
                />
              </Field>
              <Field label="Market">
                <input
                  {...register('market')}
                  placeholder="Miami, South Florida…"
                  className="w-full px-3 py-2 rounded-md border border-border bg-bg text-sm"
                />
              </Field>
              <Field label="Submarket">
                <input
                  {...register('submarket')}
                  placeholder="Doral, Hialeah…"
                  className="w-full px-3 py-2 rounded-md border border-border bg-bg text-sm"
                />
              </Field>
            </div>

            <Field label="Observation">
              <textarea
                {...register('observation')}
                rows={4}
                placeholder="Longer narrative — keep it factual. Interpretation belongs in the IC memo."
                className="w-full px-3 py-2 rounded-md border border-border bg-bg text-sm"
              />
            </Field>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Source URL">
                <input
                  {...register('url')}
                  placeholder="https://…"
                  className="w-full px-3 py-2 rounded-md border border-border bg-bg text-sm"
                />
              </Field>
              <Field label="Attachment link (SharePoint)">
                <input
                  {...register('attachmentLink')}
                  placeholder="https://…/sharepoint.../report.pdf"
                  className="w-full px-3 py-2 rounded-md border border-border bg-bg text-sm"
                />
              </Field>
            </div>

            <Field label="Tags (comma-separated)">
              <input
                {...register('tagsText')}
                placeholder="cap-rate, warehouse, tenant-credit"
                className="w-full px-3 py-2 rounded-md border border-border bg-bg text-sm"
              />
            </Field>

            {/* IC memo flagging */}
            <div className="border-t border-border pt-5">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={icHighlight}
                  onChange={(e) => setIcHighlight(e.target.checked)}
                />
                <Star className={`size-4 ${icHighlight ? 'fill-warning text-warning' : 'text-fg-subtle'}`} />
                <span className="text-sm font-medium text-fg">Memo-worthy (flag for IC storyline)</span>
              </label>
              {icHighlight && (
                <div className="mt-3">
                  <Field label="Why this matters">
                    <textarea
                      {...register('icNote')}
                      rows={2}
                      placeholder="One-sentence note for future-you: why include this in a memo?"
                      className="w-full px-3 py-2 rounded-md border border-border bg-bg text-sm"
                    />
                  </Field>
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="sticky bottom-0 bg-bg/95 backdrop-blur-md border-t border-border px-7 py-4 flex items-center justify-between">
            {!isNew && (
              <button
                type="button"
                onClick={handleDelete}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-md text-sm text-danger hover:bg-danger/10"
              >
                <Trash2 className="size-4" /> Delete
              </button>
            )}
            <div className="flex-1" />
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md text-sm text-fg-muted hover:bg-bg-subtle"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md text-sm font-medium bg-accent text-bg hover:bg-accent/90 ml-2"
            >
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-fg-muted mb-1">
        {label}{required ? <span className="text-danger">*</span> : null}
      </label>
      {children}
    </div>
  );
}
