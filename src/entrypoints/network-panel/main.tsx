import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { exportNetwork, type NetworkEntry } from '@/lib/network-export';
import { parseExclusions } from '@/lib/network-exclusions';
import './panel.css';

function NetworkPanel({ site }: { site: string }) {
  const storageKey = 'network-exclusions-lines:' + site;
  const [input, setInput] = useState(() => site ? localStorage.getItem(storageKey) ??
    (localStorage.getItem('network-exclusions:' + site) ?? '').split(/[,，]/)
      .map(rule => rule.trim()).filter(Boolean).join('\n') : '');
  const { rules, invalid } = parseExclusions(input);
  const [all, setAll] = useState(false);
  const [curl, setCurl] = useState(false);
  const [since, setSince] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [fallback, setFallback] = useState('');

  async function copy() {
    setBusy(true);
    setMessage('正在整理网络记录…');
    setFallback('');
    try {
      const entries = await new Promise<NetworkEntry[]>((resolve, reject) =>
        browser.devtools.network.getHAR(log => {
          if (!Array.isArray(log?.entries)) reject(new Error('无法读取网络记录'));
          else resolve(log.entries);
        }));
      const report = await exportNetwork(entries, all, since, curl, rules);
      if (!report.count) {
        setMessage(report.excluded ? `当前 ${report.excluded} 条请求均已排除。` :
          '当前范围没有请求。请在打开开发者工具后操作页面，再复制。');
        return;
      }
      const json = JSON.stringify(report, null, 2);
      try {
        await navigator.clipboard.writeText(json);
        setMessage(`已复制 ${report.count} 条请求，按网址排除 ${report.excluded} 条，${report.truncatedBodies} 处正文截断，${report.unavailableBodies} 处正文不可用。`);
      } catch {
        setFallback(json);
        setMessage('浏览器未允许复制。点击下方文本即可全选并手动复制。');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '读取失败，请重试。');
    } finally {
      setBusy(false);
    }
  }

  return <main><h1>网络记录导出</h1>
    <fieldset disabled={busy}><legend>导出范围</legend>
      <select aria-label="请求类型" value={all ? 'all' : 'api'} onChange={e => setAll(e.target.value === 'all')}>
        <option value="api">接口请求（Fetch / XHR）</option><option value="all">全部请求</option>
      </select>
      <label><input type="checkbox" checked={curl} onChange={e => setCurl(e.target.checked)} /> 附带脱敏 cURL（Bash）</label>
      <label className="exclusions">排除网址
        <textarea rows={4} spellCheck={false} value={input} aria-invalid={!!invalid.length} aria-describedby="rule-summary"
          placeholder={'logs.example.com\napi.example.com/report?type=heartbeat'}
          onChange={e => {
            const value = e.target.value;
            setInput(value);
            setFallback('');
            setMessage('');
            if (site) localStorage.setItem(storageKey, value);
          }} />
      </label>
      <small id="rule-summary">{invalid.length ? '无效网址：' + invalid.join('，') :
        `每行一条规则，已识别 ${rules.length} 条规则。`}</small>
      <p>{since ? '起点：' + new Date(since).toLocaleTimeString() : '包含 DevTools 已记录的请求'}</p>
      <button onClick={() => { setSince(Date.now()); setMessage(''); setFallback(''); }}>从现在开始记录</button>
      {since > 0 && <button onClick={() => setSince(0)}>取消时间限制</button>}
    </fieldset>
    <button className="primary" disabled={busy || !!invalid.length} onClick={copy}>复制网络记录</button>
    <p role="status">{message}</p>
    {fallback && <textarea aria-label="网络记录 JSON" readOnly value={fallback} onFocus={e => e.target.select()} />}
  </main>;
}
function App() {
  const [site, setSite] = useState<string | null>(null);
  useEffect(() => {
    let initial = true;
    const navigate = (address: string) => {
      initial = false;
      const origin = URL.canParse(address) ? new URL(address).origin : 'null';
      setSite(origin === 'null' ? '' : origin);
    };
    browser.devtools.network.onNavigated.addListener(navigate);
    browser.tabs.get(browser.devtools.inspectedWindow.tabId).then(tab => {
      if (initial) navigate(tab.url ?? '');
    }).catch(() => { if (initial) navigate(''); });
    return () => {
      initial = false;
      browser.devtools.network.onNavigated.removeListener(navigate);
    };
  }, []);
  return site === null ? null : <NetworkPanel key={site} site={site} />;
}
createRoot(document.getElementById('root')!).render(<App />);
