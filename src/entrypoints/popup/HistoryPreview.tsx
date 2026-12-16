import { useCallback, useEffect, useRef, useState } from 'react';

import type { ReadHistoryRecord } from '@/types';
import { previewItems } from '@/utils/historyPreview';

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

export function HistoryPreview({ anchor, name, site, onEnter, onLeave }: PreviewProps) {
  const { record, top, bottom } = anchor;
  const below = window.innerHeight - bottom;
  const above = below < 272 && top > below;
  const placement = above ? { bottom: window.innerHeight - top } : { top: bottom };
  const rows = previewItems(record.items);
  return <aside
    aria-label="历史预览"
    onMouseEnter={onEnter}
    onMouseLeave={onLeave}
    style={placement}
    className={'fixed z-40 w-[332px] max-w-[94vw] py-1 text-xs ' +
      (anchor.alignLeft ? 'left-4' : 'right-4')}
  >
    <div className="flex max-h-[260px] flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg">
      <div className="space-y-1 border-b bg-muted/50 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <b className="truncate text-sm">{name} {record.staffName && record.staffCode}</b>
          <span className="shrink-0 text-muted-foreground">已保存 {rows.length} 项</span>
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
            <span className="text-muted-foreground">{row.source} · {row.bytes} B</span>
          </div>
          <pre className="whitespace-pre-wrap break-all">{row.value || '空字符串'}</pre>
        </div>)}
      </div>
    </div>
  </aside>;
}
