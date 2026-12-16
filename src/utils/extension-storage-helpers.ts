import type { CookieData } from "@/types";

/**
 * 根据页面 URL 生成 `permissions` API 使用的 origin 匹配串（含路径通配）。
 *
 * @param pageUrl 当前页完整 URL（含协议与主机）
 * @returns 形如 `https://example.com/*` 的匹配模式
 */
export function originMatchPatternForUrl(pageUrl: URL): string {
  return `${pageUrl.protocol}//${pageUrl.hostname}/*`;
}

/**
 * 检测扩展是否对该 URL 拥有**有效主机权限**（与用户「站点访问」设置一致）。
 * manifest 已声明 `cookies` 时，勿与 `permissions: ['cookies']` 组合进 `contains`，否则易被误判为未授权。
 *
 * @param pageUrl 目标页面 URL
 */
export async function hasEffectiveHostPermission(pageUrl: URL): Promise<boolean> {
  return browser.permissions.contains({
    origins: [originMatchPatternForUrl(pageUrl)],
  });
}

/**
 * 确保拥有该 URL 对应主机权限；若无则发起 `request`（需在用户手势上下文中调用才可能弹窗）。
 *
 * @param pageUrl 目标页面 URL
 * @returns 用户是否已授权（或原本已有权限）
 */
export async function ensureEffectiveHostPermission(pageUrl: URL): Promise<boolean> {
  if (await hasEffectiveHostPermission(pageUrl)) return true;
  return browser.permissions.request({
    origins: [originMatchPatternForUrl(pageUrl)],
  });
}

/**
 * 将 `chrome.cookies` 返回的 Cookie 转为项目内 `CookieData`。
 *
 * @param c Chrome Cookie 对象
 */
export function chromeCookieToCookieData(c: chrome.cookies.Cookie): CookieData {
  return {
    name: c.name,
    value: c.value,
    domain: c.domain,
    path: c.path,
    secure: c.secure,
    httpOnly: c.httpOnly,
    sameSite: c.sameSite,
    expirationDate: c.expirationDate,
  };
}

/**
 * 查询当前窗口的活动标签页（需含 `url` 才可用于源站校验）。
 */
export async function queryActiveTabInCurrentWindow(): Promise<
  chrome.tabs.Tab | undefined
> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

/**
 * 校验「声明的源 URL」与当前标签页是否同主机，用于读 LS/SS 注入与读 Cookie 的一致性。
 *
 * @param sourceUrl 调用方声明的源地址
 * @param tabUrl 当前活动标签 `tab.url`
 * @returns 若不同主机则返回错误响应；一致则返回 `null`
 */
export function readSourceHostnameGuard(
  sourceUrl: string,
  tabUrl: string,
): { success: false; error: string } | null {
  const expectedUrl = new URL(sourceUrl);
  const currentUrl = new URL(tabUrl);
  if (expectedUrl.hostname !== currentUrl.hostname) {
    return {
      success: false,
      error: `请在源站点（${expectedUrl.hostname}）页面执行`,
    };
  }
  return null;
}

type StorageBatchResult = { ok: string[]; fail: string[] };

/**
 * 在指定标签页的 MAIN world 中批量写入 `localStorage` 或 `sessionStorage`。
 *
 * @param tabId 标签页 ID
 * @param entries 键值对列表
 * @param area 存储分区
 * @returns 成功与失败的 key 列表
 */
export async function executeStorageBatchWrite(
  tabId: number,
  entries: [string, string][],
  area: "local" | "session",
  expectedUrl: string,
): Promise<StorageBatchResult> {
  if (entries.length === 0) {
    return { ok: [], fail: [] };
  }
  const res = await chrome.scripting.executeScript({
    target: { tabId },
    func: (payload: { expectedUrl: string; entries: [string, string][]; area: "local" | "session" }) => {
      if (location.href !== payload.expectedUrl) throw new Error("目标已变化");
      const store =
        payload.area === "local" ? window.localStorage : window.sessionStorage;
      const ok: string[] = [];
      const fail: string[] = [];
      for (const [k, v] of payload.entries) {
        try {
          store.setItem(k, v);
          ok.push(k);
        } catch {
          fail.push(k);
        }
      }
      return { ok, fail };
    },
    args: [{ expectedUrl, entries, area }],
    world: "MAIN",
  });
  const raw = res?.[0]?.result as StorageBatchResult | undefined;
  if (!raw) throw new Error("目标已变化或写入失败");
  return raw;
}

/**
 * 批量删除指定存储区域中的 key。
 *
 * @param tabId 目标标签页 ID
 * @param keys 待删除的 key 列表
 * @param area 存储区域：localStorage 或 sessionStorage
 * @returns 成功与失败的 key 列表
 */
export async function executeStorageBatchRemove(
  tabId: number,
  keys: string[],
  area: "local" | "session",
): Promise<StorageBatchResult> {
  if (keys.length === 0) {
    return { ok: [], fail: [] };
  }
  const res = await chrome.scripting.executeScript({
    target: { tabId },
    func: (payload: { keys: string[]; area: "local" | "session" }) => {
      const store =
        payload.area === "local" ? window.localStorage : window.sessionStorage;
      const ok: string[] = [];
      const fail: string[] = [];
      for (const k of payload.keys) {
        try {
          store.removeItem(k);
          ok.push(k);
        } catch {
          fail.push(k);
        }
      }
      return { ok, fail };
    },
    args: [{ keys, area }],
    world: "MAIN",
  });
  const raw = res?.[0]?.result as StorageBatchResult | undefined;
  return raw ?? { ok: [], fail: [] };
}

/**
 * 清空指定标签页的全部 localStorage 或 sessionStorage。
 *
 * @param tabId 目标标签页 ID
 * @param area 存储区域：localStorage 或 sessionStorage
 */
export async function executeStorageClearAll(
  tabId: number,
  area: "local" | "session",
  expectedUrl: string,
): Promise<void> {
  const result = await chrome.scripting.executeScript({
    target: { tabId },
    func: (payload: { expectedUrl: string; area: "local" | "session" }) => {
      if (location.href !== payload.expectedUrl) throw new Error("目标已变化");
      const store =
        payload.area === "local" ? window.localStorage : window.sessionStorage;
      store.clear();
      return true;
    },
    args: [{ expectedUrl, area }],
    world: "MAIN",
  });
  if (!result[0]?.result) throw new Error("清理失败");
}

/**
 * 获取指定 URL 的全部 Cookie 并删除。
 *
 * @param targetUrl 目标 URL
 * @returns 成功数与错误信息
 */
export async function removeAllCookiesOnUrl(
  targetUrl: string,
): Promise<{ successCount: number; errors: string[] }> {
  const errors: string[] = [];
  let successCount = 0;
  try {
    const cookies = await browser.cookies.getAll({ url: targetUrl });
    for (const cookie of cookies) {
      try {
        await browser.cookies.remove({
          url: targetUrl,
          name: cookie.name,
          storeId: cookie.storeId,
        });
        successCount++;
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        errors.push(`${cookie.name}: ${errorMsg}`);
      }
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    errors.push(`获取 Cookie 列表失败: ${errorMsg}`);
  }
  return { successCount, errors };
}

/**
 * 批量删除 Cookie。
 *
 * @param targetUrl 删除时传给 `cookies.remove` 的 URL
 * @param cookieNames 待删除的 Cookie 名称列表
 * @returns 成功数与错误信息
 */
export async function removeCookiesOnUrl(
  targetUrl: string,
  cookieNames: string[],
): Promise<{ successCount: number; errors: string[] }> {
  const errors: string[] = [];
  let successCount = 0;
  for (const name of cookieNames) {
    try {
      await browser.cookies.remove({
        url: targetUrl,
        name,
      });
      successCount++;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      errors.push(`${name}: ${errorMsg}`);
      console.error(`Failed to remove cookie ${name}:`, err);
    }
  }
  return { successCount, errors };
}

/**
 * 按目标页协议写入 Cookie，并回读验证（需已具备目标页主机权限）。
 *
 * @param pageUrl 目标页完整 URL
 * @param cookies 待写入的 Cookie 列表
 */
export async function setCookiesOnUrl(
  pageUrl: URL,
  cookies: CookieData[],
): Promise<{ successCount: number; errors: string[] }> {
  const errors: string[] = [];
  let successCount = 0;
  const isHttp = pageUrl.protocol === "http:";
  const isHttps = pageUrl.protocol === "https:";
  for (const cookie of cookies) {
    try {
      if (
        cookie.expirationDate !== undefined &&
        cookie.expirationDate <= Date.now() / 1000
      ) {
        throw new Error("历史 Cookie 已过期，请重新读取");
      }

      let sameSite = cookie.sameSite ?? "lax";
      if (isHttp && sameSite === "no_restriction") {
        sameSite = "lax";
      }
      const secure =
        !isHttp && (sameSite === "no_restriction" || (cookie.secure ?? isHttps));
      const path = cookie.path || "/";
      const httpOnly = cookie.httpOnly ?? false;
      const written = await browser.cookies.set({
        url: pageUrl.href,
        name: cookie.name,
        value: cookie.value,
        path,
        secure,
        httpOnly,
        sameSite,
        expirationDate: cookie.expirationDate,
      });

      // 按域名和路径回读，允许 Cookie 路径与当前页面路径不同。
      const stored = await browser.cookies.getAll({
        domain: pageUrl.hostname,
        name: cookie.name,
        path,
        storeId: written?.storeId,
      });
      const verified = stored.some(
        (entry) =>
          entry.hostOnly &&
          !entry.partitionKey &&
          entry.domain === pageUrl.hostname &&
          entry.name === cookie.name &&
          entry.path === path &&
          entry.value === cookie.value &&
          entry.secure === secure &&
          entry.httpOnly === httpOnly &&
          entry.sameSite === sameSite,
      );
      if (!verified) {
        throw new Error("写入后回读未找到匹配的 Cookie");
      }
      successCount++;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      errors.push(`${cookie.name}: ${errorMsg}`);
      console.error(`Failed to set cookie ${cookie.name}:`, err);
    }
  }
  return { successCount, errors };
}
