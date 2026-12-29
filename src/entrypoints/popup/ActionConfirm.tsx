import { useLayoutEffect, useRef } from 'react';
import { ArrowRightLeft, Trash2, TriangleAlert, X } from 'lucide-react';

import { Button } from '@/components/ui/button';

export type Confirmation = { execute: () => void } & (
  | { kind: 'clear'; origin: string }
  | { kind: 'reset'; origin: string; account: string }
  | { kind: 'delete'; origin: string; account: string; anchor: DOMRect }
);

const labels = {
  clear: ['清理站点数据', '确认清理'],
  reset: ['清理并切换账号', '清理并切换'],
  delete: ['删除账号记录', '确认删除'],
};

export function ActionConfirm({ action, close }: { action: Confirmation; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [title, submit] = labels[action.kind];
  const reset = action.kind === 'reset';
  const compact = action.kind === 'delete';
  const Icon = reset ? ArrowRightLeft : Trash2;

  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    cancel.current?.focus();
    return () => node.close();
  }, []);

  const center = compact ? action.anchor.left + action.anchor.width / 2 : 0;
  const position = compact ? {
    top: action.anchor.bottom + 15,
    left: Math.max(12, Math.min(center - 150, window.innerWidth - 312)),
  } : undefined;

  return <dialog ref={dialog} style={position} aria-labelledby="confirm-title" aria-describedby="confirm-description"
    className={'fixed rounded-xl border bg-popover text-popover-foreground shadow-xl ' +
      'motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150 ' +
      (compact ? 'm-0 w-[300px] overflow-visible backdrop:bg-transparent' : 'm-auto w-[380px] backdrop:bg-black/35')}
    onCancel={e => { e.preventDefault(); close(); }}
    onKeyDown={e => {
      e.stopPropagation();
      if (e.key === 'Enter' && (e.ctrlKey || e.repeat)) e.preventDefault();
    }}
    onClick={e => { if (e.target === e.currentTarget) close(); }}>
    {position && <span aria-hidden className="absolute -top-1.5 size-3 rotate-45 border-t border-l bg-popover"
      style={{ left: center - position.left - 6 }} />}
    <div className={compact ? 'max-h-[65vh] space-y-3 overflow-auto p-4' : 'space-y-4 p-5'}>
      <div className="flex items-center gap-2.5">
        <span className={'grid size-8 place-items-center rounded-lg ' + (reset
          ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
          : 'bg-red-500/10 text-red-600 dark:text-red-400')}>
          <Icon size={17} />
        </span>
        <h2 id="confirm-title" className="text-base font-semibold">{title}</h2>
        <Button variant="ghost" size="icon-sm" className="ml-auto text-muted-foreground"
          aria-label="关闭确认框" onClick={close}><X /></Button>
      </div>
      <div id="confirm-description" className="space-y-3 text-xs leading-5">
        {compact ? <>
          <div className="break-all rounded-lg bg-muted/60 px-3 py-2">
            <b className="text-sm">{action.account}</b>
            <div className="text-muted-foreground">{action.origin}</div>
          </div>
          <p>删除记录及备注，不影响当前网页数据。</p>
        </> : <>
          <div className="space-y-2 rounded-lg border bg-muted/40 px-3 py-2.5">
            <div className="flex gap-3">
              <span className="shrink-0 text-muted-foreground">目标站点</span>
              <b className="break-all">{action.origin}</b>
            </div>
            {reset && <div className="flex gap-3">
              <span className="shrink-0 text-muted-foreground">切换账号</span>
              <b className="break-all">{action.account}</b>
            </div>}
          </div>
          <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 px-1">
            <dt>LocalStorage</dt><dd>全部清空</dd>
            {reset ? <><dt>SessionStorage</dt><dd>全部清空</dd></>
              : <><dt>Cookie</dt><dd>当前网址</dd></>}
          </dl>
          <p className="flex items-start gap-2 text-amber-800 dark:text-amber-300">
            <TriangleAlert size={15} className="mt-0.5 shrink-0" />
            {reset ? '清空后将写入所选账号的数据。清空操作无法撤销。' : '清理后将自动刷新页面。此操作无法撤销。'}
          </p>
        </>}
      </div>
      <div className="flex justify-end gap-2">
        <Button ref={cancel} size="sm" variant="outline" onClick={close}>取消</Button>
        <Button size="sm" variant={reset ? 'default' : 'destructive'}
          className={reset ? 'bg-indigo-600 text-white hover:bg-indigo-700' : ''}
          onClick={() => { close(); action.execute(); }}>{submit}</Button>
      </div>
    </div>
  </dialog>;
}
