import { expect, it } from 'vitest';
import { differences, environment, environments, sameTarget, writable } from '../utils/workbench';

const config = { updatedAt: 1, storageKeys: ['theme'],
  environments: '订单 测试 https://test.example.com theme,lang\n订单 生产 http://localhost:9000' };

it('精确匹配站点，默认保护未知站点和显式生产环境', () => {
  expect(writable('http://localhost:8080')).toBe(true);
  expect(writable('http://localhost:9000', config)).toBe(false);
  expect(writable('chrome://extensions')).toBe(false);
  expect(writable('http://test.example.com', config)).toBe(false);
  expect(writable('https://test.example.com:8443', config)).toBe(false);
  expect(writable('https://test.example.com/x', config)).toBe(true);
  expect(environment('https://test.example.com/x', config)?.keys).toEqual(['theme', 'lang']);
  expect(() => environments(config.environments + '\n订单 开发 https://test.example.com')).toThrow();
  expect(() => environments('订单 开发 https://example.com/path')).toThrow();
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
