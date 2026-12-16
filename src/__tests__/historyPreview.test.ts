import { describe, expect, it } from 'vitest';

import type { UnifiedStorageItem } from '../types';
import { previewItems, serializeHistoryValues } from '../utils/historyPreview';

function local(key: string, value: string): UnifiedStorageItem {
  return { source: 'localStorage', key, value };
}

describe('历史预览与详情复制', () => {
  it('不要求界面配置键名，原样保留业务字段、空白和嵌套数组', () => {
    const items = [
      local('orderFilter', ' {\r\n "city":"杭州", "lines":[{"qty":2,"cost":3.50}, null], "closed":false\n} '),
      local('入库日期', '2026-12-16'),
      local('draft.note', '  首次提交\n请核对数量  '),
      local('isArchived', 'false'),
      local('projectCount', '0027'),
      local('selectedRegions', '["上海","杭州"]'),
      local('workflow.status', 'APPROVED'),
    ];
    const rows = previewItems(items);
    expect(rows.map(row => row.value)).toEqual(items.map(item => item.value));
    expect(JSON.parse(serializeHistoryValues(rows)).localStorage)
      .toEqual(items.map(({ key, value }) => ({ key, value })));
  });

  it('保留含 Token 字段、转义键及重复键的原始 JSON 字符串', () => {
    const items = [
      local('userInfo', '[{"meta":{"access_token":"test"}}]'),
      local('draft', '{"\\u0074oken":"sample","id":1}'),
      local('draft', '{"city":"demo-private","city":"杭州"}'),
      local('api-key', 'short'),
      local('external', 'Abadd0ba7faff4192daa72edb66e7e798'),
    ];
    const rows = previewItems(items);
    expect(JSON.parse(serializeHistoryValues(rows)).localStorage)
      .toEqual(items.map(({ key, value }) => ({ key, value })));
  });

  it('单条和分组 JSON 均保留原始空格、换行、大小写和引号', () => {
    const raw = '  {\r\n  "ui": {"theme": "Dark", "pageSize": 20},\n "language":"zh-CN"\n}  ';
    const rows = previewItems([local('preferences', raw), local('theme', '"light"')]);
    expect(rows[0].value).toBe(raw);
    expect(rows[1].value).toBe('"light"');
    expect(JSON.parse(serializeHistoryValues(rows)).localStorage[0].value).toBe(raw);
  });

  it('按来源区分同名键，同一来源的重复项也不覆盖', () => {
    const items: UnifiedStorageItem[] = [
      local('theme', 'light'), local('theme', 'dark'),
      { source: 'sessionStorage', key: 'theme', value: 'system' },
      { source: 'cookie', key: 'locale', value: 'zh_CN' },
    ];
    expect(JSON.parse(serializeHistoryValues(previewItems(items)))).toEqual({
      localStorage: [{ key: 'theme', value: 'light' }, { key: 'theme', value: 'dark' }],
      sessionStorage: [{ key: 'theme', value: 'system' }],
      cookie: [{ key: 'locale', value: 'zh_CN' }],
    });
  });

  it('完整复制各来源的原值，包括账号 Token 和 HttpOnly Cookie', () => {
    const items: UnifiedStorageItem[] = [
      local('token', 'synthetic-token-value'),
      local('custom', 'abA4/'.repeat(100)),
      local('settings', '{"count":4,"count":5'),
      { source: 'sessionStorage', key: 'sessionId', value: '\r\n  synthetic/id  ' },
      { source: 'cookie', key: 'sessionToken', value: 'saved-cookie-value',
        cookieData: { name: 'sessionToken', value: 'unused-metadata-value', httpOnly: true } },
    ];
    const rows = previewItems(items);
    expect(rows.map(row => row.value)).toEqual(items.map(item => item.value));
    expect(JSON.parse(serializeHistoryValues(rows))).toEqual({
      localStorage: items.slice(0, 3).map(({ key, value }) => ({ key, value })),
      sessionStorage: [{ key: 'sessionId', value: '\r\n  synthetic/id  ' }],
      cookie: [{ key: 'sessionToken', value: 'saved-cookie-value' }],
    });
  });

  it('空字符串和仅包含空白的值原样复制', () => {
    const rows = previewItems([local('theme', ''), local('note', '  \r\n\t ')]);
    expect(JSON.parse(serializeHistoryValues(rows))).toEqual({
      localStorage: [{ key: 'theme', value: '' }, { key: 'note', value: '  \r\n\t ' }],
    });
    expect(JSON.parse(serializeHistoryValues([]))).toEqual({});
  });
});
