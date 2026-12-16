import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, CopyPlus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { ReadHistoryRecord } from '@/types';
import { previewItems, serializeHistoryValues } from '@/utils/historyPreview';
import { useHistoryCopy } from './useHistoryCopy';

interface Anchor {
  record: ReadHistoryRecord;
  top: number;
  bottom: number;
  alignLeft: boolean;
}

export function useHistoryPreview() {
  const [anchor, setAnchor] = useState<Anchor>();
  const timer = useRef<number | undefined>(undefined);
  const cancel = () => window.clearTimeout(timer.current);

  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current);
    setAnchor(undefined);
  }, []);

  function enter(record: ReadHistoryRecord, row: HTMLElement, x: number) {
    cancel();
    if (anchor?.record === record) return;
    setAnchor(undefined);
    timer.current = window.setTimeout(() => {
      if (!row.isConnected || !row.matches(':hover')) return;
      const { top, bottom } = row.getBoundingClientRect();
      setAnchor({ record, top, bottom, alignLeft: x > window.innerWidth / 2 });
    }, 300);
  }

  function leave() {
    cancel();
    if (anchor) timer.current = window.setTimeout(dismiss, 200);
  }

  useEffect(() => {
    window.addEventListener('blur', dismiss);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener('blur', dismiss);
    };
  }, [dismiss]);

  useEffect(() => {
    if (!anchor) return;
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    }
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [anchor, dismiss]);

  return { anchor, enter, leave, dismiss, cancel };
}

interface PreviewProps {
  anchor: Anchor;
  name: string;
  site: string;
  onEnter: () => void;
  onLeave: () => void;
}

interface CopyButtonProps {
  all?: boolean;
  copied: boolean;
  disabled: boolean;
  label: string;
  onClick: () => void;
}

function PreviewCopyButton({
  all, copied, disabled, label, onClick,
}: CopyButtonProps) {
  const Icon = copied ? Check : all ? CopyPlus : Copy;
  const tooltip = all ? '复制全部' : '复制此项';
  return <Button
    type="button"
    variant="ghost"
    size="icon-sm"
    className="group relative size-7 text-muted-foreground"
    aria-label={label}
    disabled={disabled}
    onClick={onClick}
  >
    <Icon aria-hidden="true" className={copied ? 'size-4 text-emerald-600' : 'size-4'} />
    <span aria-hidden="true"
      className="pointer-events-none absolute right-full z-10 mr-1 hidden
        rounded bg-foreground px-2 py-1 text-xs text-background
        group-hover:block group-focus-visible:block">
      {tooltip}
    </span>
  </Button>;
}

export function HistoryPreview({ anchor, name, site, onEnter, onLeave }: PreviewProps) {
  const { record, top, bottom } = anchor;
  const below = window.innerHeight - bottom;
  const above = below < 272 && top > below;
  const placement = above ? { bottom: window.innerHeight - top } : { top: bottom };
  const rows = previewItems(record.items);
  const { copied, pending, copy } = useHistoryCopy();
  return <aside
    aria-label="历史预览"
    onMouseEnter={onEnter}
    onMouseLeave={onLeave}
    onKeyDown={event => event.stopPropagation()}
    style={placement}
    className={'fixed z-40 w-[332px] max-w-[94vw] py-1 text-xs ' +
      (anchor.alignLeft ? 'left-4' : 'right-4')}
  >
    <div className="flex max-h-[260px] flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg">
      <div className="space-y-1 border-b bg-muted/50 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <b className="truncate text-sm">{name} {record.staffName && record.staffCode}</b>
          <div className="flex shrink-0 items-center gap-1">
            <span className="text-muted-foreground">已保存 {rows.length} 项</span>
            <PreviewCopyButton all label="复制全部" disabled={pending || !rows.length}
              copied={copied === 'all'}
              onClick={() => copy('all', serializeHistoryValues(rows))} />
          </div>
        </div>
        <div className="flex justify-between gap-2 text-muted-foreground">
          <span className="truncate">{site}</span>
          <time className="shrink-0">{new Date(record.timestamp).toLocaleString('zh-CN')}</time>
        </div>
      </div>
      <div className="min-h-0 divide-y overflow-auto overscroll-contain px-3">
        {rows.map((row, i) => <div key={i} className="space-y-1 py-2">
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all font-semibold">{row.key}</code>
            <span className="shrink-0 text-muted-foreground">{row.source} · {row.bytes} B</span>
            <PreviewCopyButton label={'复制 ' + row.source + ' 的 ' + row.key}
              disabled={pending} copied={copied === i} onClick={() => copy(i, row.value)} />
          </div>
          <pre className="whitespace-pre-wrap break-all">{row.value || '空字符串'}</pre>
        </div>)}
      </div>
    </div>
    <span className="sr-only" role="status">
      {copied === 'all' ? '已复制全部 ' + rows.length + ' 项' :
        copied !== undefined ? '已复制此项' : ''}
    </span>
  </aside>;
}
