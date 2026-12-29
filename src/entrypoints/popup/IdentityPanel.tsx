import { ArrowRight, ChevronRight, Database, Globe, LoaderCircle, Monitor, RotateCcw, Star, Terminal, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { artworkIndex, type Skin } from './appearance';
import { host, identity, label, type Account } from './accountDisplay';
import type { Workbench } from './useWorkbench';

type PanelProps = { model: Workbench };
type AccountProps = { account: Account; skin: Skin };

// 两套山水图集各 2 列 4 行，像素图集 4 列 2 行。
function Illustration({ index, pixel = false }: { index: number; pixel?: boolean }) {
  const columns = pixel ? 4 : 2;
  const x = index % columns / (columns - 1);
  const y = Math.floor(index / columns) / (8 / columns - 1);
  return <span aria-hidden className={pixel ? 'illustration pixel' : 'illustration'}
    style={{ backgroundPosition: x * 100 + '% ' + y * 100 + '%' }} />;
}

export function Portrait({ account, skin }: AccountProps) {
  const index = artworkIndex(account);
  const print = skin === 'canvas' || skin === 'terminal';
  return <span aria-hidden className="portrait" data-scene={index}>
    {print ? <Illustration index={index} pixel={skin === 'terminal'} /> : label(account)[0]}
  </span>;
}

export function Favorite({ model, account }: PanelProps & { account: Account }) {
  const active = !!model.info(account).star;
  return <button className="favorite" aria-label={'收藏 ' + label(account)}
    aria-pressed={active} title={active ? '取消收藏' : '收藏账号'} disabled={!!model.busy}
    onClick={() => void model.annotate(account, { star: !active })}>
    <Star size={16} fill={active ? 'currentColor' : 'none'} />
  </button>;
}

function ClearButton({ model, legacy }: PanelProps & { legacy?: boolean }) {
  const Icon = model.busy === '清除' ? LoaderCircle : legacy ? RotateCcw : Trash2;
  return <span className="clear-target" title={model.clearRestriction || '清除目标的 Local 和 Cookie'}>
    <Button type="button" variant="ghost" size={legacy ? 'sm' : 'icon-sm'}
      className="h-7 px-1.5 hover:bg-destructive/10 hover:text-destructive"
      aria-label="清除目标的 Local 和 Cookie" disabled={!!model.clearRestriction} onClick={model.requestClear}>
      <Icon className={model.busy === '清除' ? 'animate-spin' : ''} />
      {legacy && '清除'}
    </Button>
  </span>;
}

function Stage({ model }: PanelProps) {
  const target = model.target;
  if (!target?.stage) return null;
  return <span className="site-stage" data-production={target.stage === '生产'}
    title={[target.system, target.stage, target.origin].filter(Boolean).join(' · ')}>
    {target.system && <span className="stage-system">{target.system}</span>}
    {target.stage}{target.stage === '生产' && ' · 只读'}
  </span>;
}

export function TargetBar({ model, legacy }: PanelProps & { legacy?: boolean }) {
  return <div className="target-bar">
    {legacy ? <span className="legacy-caption">读取并写入存储数据到当前标签页</span>
      : <><Monitor size={15} /><span>目标</span></>}
    <b title={model.target?.origin} className="truncate">{model.target?.origin ?? '当前页面不可用'}</b>
    <Stage model={model} />
    <ClearButton model={model} legacy={legacy} />
  </div>;
}

function DetailsLink({ model }: PanelProps) {
  const { current, busy } = model;
  return <button className="details-link" disabled={!current || !!busy}
    onClick={() => current && model.choose(current, true)}>
    查看详情<ChevronRight size={15} />
  </button>;
}

function TicketHead({ model, wide = false }: PanelProps & { wide?: boolean }) {
  const { current } = model;
  const note = current && model.info(current).note;
  return <div className="ticket-head">
    <Illustration index={current ? artworkIndex(current) : 0} />
    <div className="ticket-type">
      <span className="ticket-status">{current ? '已选择' : '待选择'}</span>
      <div className="ticket-name">
        <b title={current && identity(current)}>{current ? label(current) : '选择账号'}</b>
        {wide && current?.staffName && <span>{current.staffCode}</span>}
      </div>
      <p title={note} className="truncate">
        {current ? note || (current.staffName && !wide ? current.staffCode : '') || '已保存' : '读取或选择历史记录'}
        {wide && current && ' · ' + current.items.length + ' 项'}
      </p>
      {wide && current && <div className="ticket-tools">
        <Favorite model={model} account={current} />
        <DetailsLink model={model} />
      </div>}
    </div>
  </div>;
}

export function LandscapePass({ model }: PanelProps) {
  const { current, target } = model;
  return <div className="landscape-stack">
    <div className="identity-ticket">
      <TicketHead model={model} wide />
      <div className="ticket-route">
        <Globe size={15} />
        <span title={current && host(current.sourceUrl)} className="truncate">
          {current ? host(current.sourceUrl) : '来源站点'}
        </span>
        <ArrowRight size={18} />
        <Monitor size={16} />
        <b title={target?.origin} className="truncate">{target ? host(target.origin) : '当前页面不可用'}</b>
        <Stage model={model} />
        <ClearButton model={model} />
      </div>
    </div>
  </div>;
}

const areas = [
  ['cookie', 'Cookie'], ['localStorage', 'LocalStorage'], ['sessionStorage', 'SessionStorage'],
] as const;

export function Inspector({ model, terminal }: PanelProps & { terminal: boolean }) {
  const { current, target } = model;
  const from = current && host(current.sourceUrl);
  const TargetIcon = terminal ? Terminal : Monitor;
  return <aside aria-label="所选账号" className="inspector">
    <div className={terminal ? 'terminal-card' : 'identity-ticket'}>
      {terminal ? <div className="terminal-id">
        {current ? <Portrait skin="terminal" account={current} /> : <Database size={32} />}
        <div className="min-w-0">
          <b title={current && identity(current)}>{current ? label(current) : '选择账号'}</b>
          <p className="truncate">{current ? model.info(current).note || current.staffCode : '读取或选择历史记录'}</p>
        </div>
      </div> : <TicketHead model={model} />}
      <div className="transfer">
        <div className="endpoint">
          <Database />
          <div>
            <b>来源</b>
            <p title={from}>{from || '尚未选择'}</p>
          </div>
        </div>
        <span className="connector" aria-hidden />
        <div className="endpoint">
          <TargetIcon />
          <div>
            <div className="endpoint-label">
              <b>目标站点</b><Stage model={model} /><ClearButton model={model} />
            </div>
            <p title={target?.origin}>{target ? host(target.origin) : '当前页面不可用'}</p>
          </div>
        </div>
      </div>
      <dl aria-label="已保存项数">
        {areas.map(([source, name]) => <div key={source}>
          <dt>{name}</dt>
          <dd>{current?.items.filter(item => item.source === source).length ?? 0}</dd>
        </div>)}
      </dl>
      <div className="inspector-links">
        <DetailsLink model={model} />
        <Policy model={model} />
      </div>
    </div>
  </aside>;
}

export function Policy({ model }: PanelProps) {
  return <span className="policy" title={model.mode + ' · ' + model.strategy}>
    {model.quick && '快捷 · '}{model.strategy}
  </span>;
}
