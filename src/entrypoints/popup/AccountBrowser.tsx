import { useEffect, useState } from 'react';
import { Check, ChevronRight, Database, Search, UsersRound } from 'lucide-react';

import { isSplit, type Skin } from './appearance';
import { Favorite, Inspector, LandscapePass, Policy, Portrait, TargetBar } from './IdentityPanel';
import { frequentAccounts, frequentSubtitle, host, identity, label, time, type Account } from './accountDisplay';
import type { Workbench } from './useWorkbench';

type Props = { model: Workbench; skin: Skin };

export function AccountBrowser({ model, skin }: Props) {
  const legacy = skin === 'legacy';
  const split = isSplit(skin);
  const [dropdown, setDropdown] = useState(false);
  const expanded = legacy && dropdown && !model.appearanceOpen;

  useEffect(() => {
    if (!legacy || model.appearanceOpen) setDropdown(false);
  }, [legacy, model.appearanceOpen]);

  return <div className="account-browser" data-expanded={expanded}
    onBlur={event => {
      if (expanded && !event.currentTarget.contains(event.relatedTarget)) setDropdown(false);
    }}
    onKeyDown={e => {
      if (expanded && e.key === 'Escape') {
        e.stopPropagation();
        setDropdown(false);
        model.search.current?.focus();
      }
    }}>
    {skin === 'atelier' ? <LandscapePass model={model} /> :
      !split && <TargetBar model={model} legacy={legacy} />}
    {skin === 'aurora' && <FrequentAccounts model={model} />}
    <div className="account-library">
      <div className="search-strip">
        <label className="account-search">
          {skin === 'terminal' ? <ChevronRight size={20} /> : <Search size={16} />}
          <input ref={model.search} type="search" value={model.query}
            placeholder={legacy ? '搜索历史（工号/姓名/拼音），历史记录（最多 100 条）' : '搜索姓名、工号、拼音或备注'}
            aria-label="搜索账号" aria-expanded={legacy ? expanded : undefined}
            onClick={() => { if (legacy) setDropdown(true); }}
            onChange={e => {
              model.setQuery(e.target.value);
              if (legacy) setDropdown(true);
            }}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing || !model.list.length) return;
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const next = (model.cursor + (e.key === 'ArrowDown' ? 1 : -1) + model.list.length) % model.list.length;
                model.setCursor(next);
                document.getElementById('row-' + next)?.scrollIntoView({ block: 'nearest' });
              } else if (e.key === 'Enter' && !e.ctrlKey && !e.repeat && model.list[model.cursor]) {
                setDropdown(false);
                model.choose(model.list[model.cursor]);
              }
            }} />
          {!legacy && <kbd>Ctrl K</kbd>}
        </label>
        {(split || skin === 'atelier') && <SystemFilter model={model} />}
      </div>
      <div className="library-body">
        <div className="library-main">
          {legacy && <LegacyData model={model} />}
          <div className="account-results">
            <div className="account-filters">
              {legacy && <b>读取历史</b>}
              {['全部', '收藏', '最近使用'].map(f => <button key={f} aria-pressed={model.filter === f}
                onClick={() => model.setFilter(f)}>
                {f}{skin === 'atelier' && f === '全部' ? '账号' : ''} {model.filter === f && model.list.length}
              </button>)}
              {!split && skin !== 'atelier' && <SystemFilter model={model} />}
              {skin === 'atelier' && <Policy model={model} />}
            </div>
            <div className="account-list" aria-label="读取历史列表" onScroll={model.preview.dismiss}
              onPointerDownCapture={model.preview.dismiss}>
              {!model.list.length && <div className="empty-list">
                <UsersRound size={26} />
                {model.hasRecords ? '暂无匹配账号' : '在源站读取当前账号，即可在这里选择'}
                {!model.hasRecords && <button onClick={model.onMissingStorageKeys}>配置存储键名</button>}
              </div>}
              {model.list.map((account, index) => <AccountRow key={account.id} account={account}
                model={model} skin={skin} index={index} onChoose={() => {
                  if (expanded) setDropdown(false);
                  model.choose(account);
                }} />)}
            </div>
          </div>
        </div>
        {split && <Inspector model={model} terminal={skin === 'terminal'} />}
      </div>
    </div>
  </div>;
}

function SystemFilter({ model }: Pick<Props, 'model'>) {
  if (!model.systems.length) return null;
  return <select aria-label="系统" className="system-filter" value={model.system}
    onChange={e => model.setSystem(e.target.value)}>
    <option value="">所有系统</option>{model.systems.map(s => <option key={s}>{s}</option>)}
  </select>;
}

function FrequentAccounts({ model }: Pick<Props, 'model'>) {
  const frequent = frequentAccounts(model.list, model.info);
  if (!frequent.length) return null;
  return <div className="frequent">
    <h3>常用账号</h3>
    <div>
      {frequent.map(account => {
        const subtitle = frequentSubtitle(account, frequent);
        return <button key={account.id}
          aria-pressed={account === model.current} disabled={!!model.busy}
          aria-label={identity(account) + ' · ' + host(account.sourceUrl)}
          title={identity(account) + ' · ' + host(account.sourceUrl)}
          onClick={() => model.choose(account)}>
          <Portrait account={account} skin="aurora" />
          {account === model.current && <Check size={16} aria-hidden />}
          <b className="truncate">{label(account)}</b>
          {subtitle && <small className="truncate">{subtitle}</small>}
        </button>;
      })}
    </div>
  </div>;
}

function LegacyData({ model }: Pick<Props, 'model'>) {
  const { current } = model;
  return <section className="legacy-data" aria-label="当前数据">
    <div className="legacy-heading">
      <b>当前数据</b>
      <span className="truncate">{current ? identity(current) + ' · ' + current.items.length + ' 条' : '未关联历史身份'}</span>
      {current && <button disabled={!!model.busy} onClick={() => model.choose(current, true)}>详情</button>}
    </div>
    <div className="legacy-domain">
      <div className="truncate">主域名 / 端口：{current ? host(current.sourceUrl) : model.target?.origin || '—'}</div>
      <p>{model.mode} · {model.strategy}。同名键按存储来源分别写回。</p>
    </div>
    {current?.items.length ? <ul>
      {current.items.map((item, index) => <li key={index}>
        <div><Database size={14} /><b className="truncate">{item.key}</b>
          <span data-source={item.source}>{item.source}</span>
        </div>
        <p className="truncate">{item.value || '空字符串'}</p>
      </li>)}
    </ul> : <p className="legacy-empty">暂无已读取的数据。在目标业务页打开本扩展，点击「读取数据」。</p>}
  </section>;
}

function AccountRow({ model, skin, account, index, onChoose }: Props & {
  account: Account; index: number; onChoose: () => void;
}) {
  const { preview, busy, current, filter } = model;
  const note = model.info(account);
  const active = account === current;
  const source = model.source(account);
  const site = isSplit(skin) ? host(account.sourceUrl)
    : [source?.system, source?.stage, host(account.sourceUrl)].filter(Boolean).join(' · ');
  const recent = filter === '最近使用';
  const timestamp = recent ? note.used! : account.timestamp;
  const legacy = skin === 'legacy';
  const classic = skin === 'classic';
  const aurora = skin === 'aurora';
  const description = [identity(account), note.note, site, account.items.length + ' 项',
    (recent ? '使用 ' : '读取 ') + time(timestamp)].filter(Boolean).join(' · ');

  return <div className="account-row" id={'row-' + index} data-selected={active}
    data-cursor={index === model.cursor}
    onPointerMove={e => {
      if (!model.appearanceOpen && !model.confirmation && !busy) {
        preview.point(account, e.currentTarget, e.clientX);
      }
    }}
    onMouseLeave={preview.leave}>
    <button className="select-account" aria-pressed={active} aria-label={description}
      onClick={onChoose} disabled={!!busy}>
      {aurora && <span className="selection-dot">{active && <Check size={12} />}</span>}
      {!legacy && <Portrait account={account} skin={skin} />}
      <span className="row-identity">
        <span className="row-label">
          <b>{label(account)}</b>
          {account.staffName && <span>{account.staffCode}</span>}
          {(classic || aurora || legacy) && note.note && <span>{note.note}</span>}
        </span>
        {skin === 'atelier' && <span className="atelier-meta">
          {[account.staffName && account.staffCode, note.note].filter(Boolean).join(' · ') || account.items.length + ' 项'}
        </span>}
        <span className="row-site">
          {site}
          {classic && ' · ' + account.items.length + ' 项'}
          {legacy && ' · ' + account.items.length + ' 条 · ' + account.items.map(item =>
            item.source + ':' + item.key + '=' + item.value).join('; ')}
        </span>
      </span>
      {(classic || legacy) && <span className="row-time">
        {classic && <>{recent ? '使用' : '读取'}<br /></>}{time(timestamp)}
      </span>}
    </button>
    <Favorite model={model} account={account} />
    <button className="row-details" aria-label="详情" title="查看详情"
      disabled={!!busy} onClick={() => model.choose(account, true)}>
      {classic || legacy ? '详情' : <ChevronRight size={15} />}
    </button>
  </div>;
}
