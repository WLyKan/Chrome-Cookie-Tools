import { ArrowRight, ChevronLeft, Download, Upload } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { AccountBrowser } from './AccountBrowser';
import { ActionConfirm } from './ActionConfirm';
import { isSplit, type Skin } from './appearance';
import { HistoryDetails } from './HistoryDetails';
import { HistoryPreview } from './HistoryPreview';
import { Portrait, TargetBar } from './IdentityPanel';
import { host, identity, label } from './accountDisplay';
import { useWorkbench, type Workbench } from './useWorkbench';

type Props = {
  skin: Skin;
  appearanceOpen: boolean;
  onMissingStorageKeys: () => void;
};

export function OperationTab({ skin, appearanceOpen, onMissingStorageKeys }: Props) {
  const model = useWorkbench(onMissingStorageKeys, appearanceOpen);
  const { current, details, preview, list, confirmation } = model;
  const anchor = preview.anchor;

  return <section className="workbench" onKeyDown={model.onKeyDown}>
    {details && current ? <AccountDetails model={model} skin={skin} /> : <AccountBrowser skin={skin} model={model} />}
    {!appearanceOpen && !details && anchor && list.includes(anchor.record) && <HistoryPreview
      skin={skin} anchor={anchor} name={label(anchor.record)} site={host(anchor.record.sourceUrl)}
      onEnter={preview.cancel} onLeave={preview.leave} />}
    <ActionBar model={model} skin={skin} />
    {confirmation && <ActionConfirm action={confirmation} close={() => model.setConfirmation(undefined)} />}
  </section>;
}

function AccountDetails({ model, skin }: { model: Workbench; skin: Skin }) {
  const { current, busy, target, custom } = model;
  if (!current) return null;
  return <>
    <TargetBar model={model} />
    <div className="detail-bar flex items-center gap-2 border-y bg-muted/50 px-4 py-2">
      <button onClick={() => model.setDetails(false)} className="flex shrink-0 items-center">
        <ChevronLeft size={16} />返回
      </button>
      {skin !== 'legacy' && skin !== 'classic' && <Portrait account={current} skin={skin} />}
      <b className="truncate" title={identity(current)}>{label(current)}</b>
      <button disabled={!!busy} className="ml-auto shrink-0 text-xs text-red-500"
        onClick={e => model.requestDelete(e.currentTarget.getBoundingClientRect())}>
        {busy === '删除' ? '删除中…' : '删除历史'}
      </button>
      <Button size="sm" variant="outline" disabled={!target || !!busy}
        onClick={() => model.compare(current)}>对比当前页</Button>
    </div>
    <div className="detail-body min-h-0 flex-1 overflow-auto px-4 py-3">
      <input aria-label="账号备注" placeholder="添加备注，如采购审批人" maxLength={64}
        className="mb-3 w-full rounded-md border px-3 py-2" disabled={!!busy}
        value={model.info(current).note ?? ''}
        onChange={e => void model.annotate(current, { note: e.target.value })} />
      <HistoryDetails key={current.id} rows={model.detailRows} busy={!!busy}
        diff={model.diff} selected={model.indexes} onSelect={custom ? model.setIndexes : undefined} />
    </div>
  </>;
}

function ActionBar({ model, skin }: { model: Workbench; skin: Skin }) {
  const { current, target, canRead, read, write, writeRestriction, busy, mode, strategy } = model;
  const legacy = skin === 'legacy';
  const split = isSplit(skin);
  const route = model.details || skin === 'classic' || skin === 'aurora';
  const address = target && host(target.origin);
  return <footer className="action-bar">
    {route && <div className="action-route">
      <span className="truncate" title={current && host(current.sourceUrl)}>
        {current ? (skin === 'aurora' ? '' : label(current) + ' · ') + host(current.sourceUrl) : '请选择账号'}
      </span>
      <ArrowRight size={14} />
      <span className="truncate" title={target?.origin}>{address}</span>
      <span className="action-policy">{mode} · {strategy}</span>
    </div>}
    <div className="action-buttons">
      <Button variant="outline" onClick={read} disabled={!canRead}>
        <Download size={15} />{busy === '读取' ? '读取中…' : legacy ? '读取数据' : '读取当前账号'}
      </Button>
      <span title={writeRestriction || mode + ' · ' + strategy + '（Ctrl + Enter）'}>
        <Button className="write-button" disabled={!!writeRestriction}
          onClick={() => current && write(current)}>
          {legacy && <Upload size={15} />}
          <span className="truncate">
            {busy === '写入' ? '写入中…' : legacy ? '写入数据' : current ? '切换为 ' + label(current) : '写入当前页'}
          </span>
          {split && <kbd aria-hidden>Ctrl ↵</kbd>}
          {skin === 'atelier' && <ArrowRight size={16} />}
        </Button>
      </span>
    </div>
  </footer>;
}
