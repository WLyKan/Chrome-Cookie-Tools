import { expect, it } from 'vitest';
import { differences, environment, sameTarget, writable } from '../utils/workbench';

const config = { updatedAt: 1, storageKeys: ['theme'],
  environments: '订单 测试 https://test.example.com theme,lang\n订单 生产 http://localhost:9000' };

it('无需配置环境即可在普通网页写入', () => {
  expect(writable('https://unconfigured.example.com:8080/path')).toBe(true);
  expect(writable('http://localhost:8080')).toBe(true);
  expect(writable('chrome://extensions')).toBe(false);
  expect(writable('file:///example.html')).toBe(false);
});

it('按协议、域名和端口保留旧版的生产标记和站点键名', () => {
  expect(writable('http://localhost:9000/app?test', config)).toBe(false);
  expect(writable('http://localhost:8080', config)).toBe(true);
  expect(writable('https://localhost:9000', config)).toBe(true);
  expect(writable('https://test.example.com:8443', config)).toBe(true);
  expect(environment('https://test.example.com/x', config)?.keys).toEqual(['theme', 'lang']);
});

it('切换标签或页面变化时拒绝继续', () => {
  const tab = { id: 4, url: 'http://localhost:8080/' };
  expect(sameTarget(tab, 4, tab.url)).toBe(true);
  expect(sameTarget(tab, 3, tab.url)).toBe(false);
  expect(sameTarget(tab, 4, tab.url + 'new')).toBe(false);
});

it('同名不同来源分别比较，不返回原值', () => {
  const theme = { key: 'theme', source: 'localStorage' as const, value: 'dark' };
  const session = { ...theme, source: 'sessionStorage' as const };
  expect(differences([theme, session, { ...theme, key: 'lang' }],
    [session, { ...theme, value: 'light' }])).toEqual(['变更', '相同', '新增']);
});
