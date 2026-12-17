import { TableItem } from "@/components/Table";
import dayjs from "dayjs";
import type {
  ExtensionUpdateInfo,
  ReadCookiesRequest,
  WriteCookiesRequest,
  ReadLocalStorageRequest,
  WriteLocalStorageRequest,
  ReadStorageRequest,
  WriteStorageRequest,
  SaveConfigRequest,
  CheckExtensionUpdateRequest,
  ClearStorageRequest,
  MessageResponse,
  CookieData,
  StorageConfig,
  StoredCookieInfo,
  StoredLocalStorageInfo,
  LocalStorageData,
  StorageType,
  UnifiedStorageItem,
  StoredUnifiedInfo,
  ReadHistoryRecord,
} from "@/types";
import {
  DEFAULT_STORAGE_CONFIG,
  DEFAULT_TYPE,
  MessageType,
} from "@/types";
import { objectToKeyValues } from "@/utils";
import {
  chromeCookieToCookieData,
  ensureEffectiveHostPermission,
  executeStorageBatchWrite,
  executeStorageBatchRemove,
  executeStorageClearAll,
  hasEffectiveHostPermission,
  originMatchPatternForUrl,
  queryActiveTabInCurrentWindow,
  readSourceHostnameGuard,
  removeAllCookiesOnUrl,
  removeCookiesOnUrl,
  setCookiesOnUrl,
} from "@/utils/extension-storage-helpers";
import {
  applyUsernameCookieFallback,
  extractIdentityFromPersonInfoRaw,
  extractIdentityFromStorageItems,
} from "@/utils/identity";
import upsertReadHistory, { getReadHistoryRecordId } from "@/utils/readHistory";
import { WRITE_STORAGE_AREAS } from "@/utils/writeFlow";
import { differences, sameTarget, writable } from "@/utils/workbench";

function bgWarnDev(...args: unknown[]) {
  if (import.meta.env.DEV) console.warn(...args);
}

function getUrlHostForLog(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

const GITHUB_LATEST_RELEASE_API =
  "https://api.github.com/repos/WLyKan/Chrome-Cookie-Tools/releases/latest";
const GITHUB_LATEST_RELEASE_PAGE =
  "https://github.com/WLyKan/Chrome-Cookie-Tools/releases/latest";

export default defineBackground(() => {
  if (import.meta.env.DEV) {
    chrome.action.setBadgeText({ text: "DEV" });
    chrome.action.setBadgeBackgroundColor({ color: "#FCD34D" });
  }

  browser.runtime.onMessage.addListener((_message, _sender, sendResponse) => {
    handleMessage(_message).then(sendResponse);
    return true;
  });
});

/**
 * 处理消息路由
 */
async function handleMessage(message: any): Promise<MessageResponse> {
  try {
    switch (message.type) {
      case MessageType.READ_COOKIES:
        return await handleReadCookies(message as ReadCookiesRequest);
      case MessageType.WRITE_COOKIES:
        return await handleWriteCookies(message as WriteCookiesRequest);
      case MessageType.READ_LOCALSTORAGE:
        return await handleReadLocalStorage(message as ReadLocalStorageRequest);
      case MessageType.WRITE_LOCALSTORAGE:
        return await handleWriteLocalStorage(message as WriteLocalStorageRequest);
      case MessageType.GET_CONFIG:
        return await handleGetConfig();
      case MessageType.SAVE_CONFIG:
        return await handleSaveConfig(message as SaveConfigRequest);
      case MessageType.COMPARE_STORAGE: {
        const { sourceUrl, tabId, items } = message.payload;
        if (!sameTarget(await queryActiveTabInCurrentWindow(), tabId, sourceUrl)) {
          return { success: false, error: "目标已变化" };
        }
        if (items.some((i: UnifiedStorageItem) => i.source === "cookie") &&
            !await hasEffectiveHostPermission(new URL(sourceUrl))) {
          return { success: false, error: "缺少 Cookie 比较权限" };
        }
        const keys = Array.from(new Set<string>(items.map((i: UnifiedStorageItem) => i.key)));
        const result = await handleReadStorage({
          type: MessageType.READ_STORAGE, payload: { sourceUrl, keys },
        }, true);
        if (!result.success || !result.data) return { success: false, error: "无法比较" };
        return { success: true, data: differences(items, result.data) };
      }
      case MessageType.READ_STORAGE:
        return await handleReadStorage(message as ReadStorageRequest);
      case MessageType.WRITE_STORAGE:
        return await handleWriteStorage(message as WriteStorageRequest);
      case MessageType.CLEAR_STORAGE:
        return await handleClearStorage(message as ClearStorageRequest);
      case MessageType.CHECK_EXTENSION_UPDATE:
        return await handleCheckExtensionUpdate(
          message as CheckExtensionUpdateRequest,
        );
      default:
        return {
          success: false,
          error: `Unknown message type: ${message.type}`,
        };
    }
  } catch (error) {
    console.error("Error handling message:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

interface GithubLatestReleaseResponse {
  tag_name?: string;
  html_url?: string;
  prerelease?: boolean;
  draft?: boolean;
}

function extractVersionFromReleaseUrl(url: string): string | null {
  const tagMatch = url.match(/\/releases\/tag\/([^/?#]+)/i);
  if (!tagMatch?.[1]) {
    return null;
  }
  return normalizeSemver(decodeURIComponent(tagMatch[1]));
}

function normalizeSemver(version: string): string {
  return version.trim().replace(/^v/i, "");
}

function compareSemver(a: string, b: string): number {
  const aParts = normalizeSemver(a).split(".").map((part) => Number(part) || 0);
  const bParts = normalizeSemver(b).split(".").map((part) => Number(part) || 0);
  const maxLength = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < maxLength; i++) {
    const aNum = aParts[i] ?? 0;
    const bNum = bParts[i] ?? 0;
    if (aNum > bNum) return 1;
    if (aNum < bNum) return -1;
  }
  return 0;
}

/**
 * 检查扩展更新（对比当前 manifest.version 与 GitHub 最新稳定版）
 */
async function handleCheckExtensionUpdate(
  _request: CheckExtensionUpdateRequest,
): Promise<MessageResponse<ExtensionUpdateInfo>> {
  const currentVersion = chrome.runtime.getManifest().version;
  const checkedAt = Date.now();

  try {
    const response = await fetch(GITHUB_LATEST_RELEASE_API, {
      headers: {
        Accept: "application/vnd.github+json",
      },
    });

    if (!response.ok) {
      if (response.status !== 403) {
        return {
          success: false,
          error: `检查更新失败：GitHub 响应 ${response.status}`,
        };
      }

      // GitHub API 触发限流时，回退到 latest 页面重定向 URL 解析版本号。
      const fallbackResponse = await fetch(GITHUB_LATEST_RELEASE_PAGE, {
        redirect: "follow",
      });
      const fallbackVersion = extractVersionFromReleaseUrl(fallbackResponse.url);
      if (!fallbackVersion) {
        return {
          success: false,
          error: "检查更新失败：GitHub API 限流且回退解析失败",
        };
      }
      return {
        success: true,
        data: {
          currentVersion,
          latestVersion: fallbackVersion,
          hasUpdate: compareSemver(fallbackVersion, currentVersion) > 0,
          releaseUrl: fallbackResponse.url || GITHUB_LATEST_RELEASE_PAGE,
          checkedAt,
        },
      };
    }

    const release = (await response.json()) as GithubLatestReleaseResponse;
    if (release.draft || release.prerelease) {
      return {
        success: false,
        error: "检查更新失败：未获取到稳定版发布",
      };
    }

    if (!release.tag_name) {
      return {
        success: false,
        error: "检查更新失败：缺少版本号",
      };
    }

    const latestVersion = normalizeSemver(release.tag_name);
    const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;

    return {
      success: true,
      data: {
        currentVersion,
        latestVersion,
        hasUpdate,
        releaseUrl: release.html_url,
        checkedAt,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? `检查更新失败：${error.message}` : "检查更新失败",
    };
  }
}

/**
 * 读取 Cookie（兼容旧消息类型，转调统一读取后仅返回 Cookie 并写入 lastReadCookies）
 */
async function handleReadCookies(
  request: ReadCookiesRequest,
): Promise<MessageResponse<CookieData[]>> {
  const { sourceUrl, cookieNames } = request.payload;
  const unified = await handleReadStorage({
    type: MessageType.READ_STORAGE,
    payload: { sourceUrl, keys: cookieNames },
  });
  if (!unified.success || unified.data === undefined) {
    return {
      success: false,
      error: unified.error ?? "读取失败",
    };
  }
  const byKey = new Map<string, CookieData>();
  for (const item of unified.data) {
    if (item.source === "cookie" && item.cookieData) {
      byKey.set(item.key, item.cookieData);
    }
  }
  const cookies: CookieData[] = [];
  for (const name of cookieNames) {
    const c = byKey.get(name);
    if (c) cookies.push(c);
  }
  const storedInfo: StoredCookieInfo = {
    cookies,
    sourceUrl,
    timestamp: Date.now(),
  };
  await browser.storage.local.set({ lastReadCookies: storedInfo });
  return { success: true, data: cookies };
}

/**
 * 写入 Cookie（兼容旧消息类型）
 */
async function handleWriteCookies(
  request: WriteCookiesRequest,
): Promise<MessageResponse<number>> {
  const { targetUrl, cookies } = request.payload;
  const items: UnifiedStorageItem[] = cookies.map((c) => ({
    key: c.name,
    value: c.value,
    source: "cookie",
    cookieData: c,
  }));
  const res = await handleWriteStorage({
    type: MessageType.WRITE_STORAGE,
    payload: { targetUrl, items, tabId: (await queryActiveTabInCurrentWindow())?.id },
  });
  if (!res.success) {
    return { success: false, error: res.error || "Failed to write cookies" };
  }
  return { success: true, data: res.data!.okCount };
}

/**
 * 读取 LocalStorage（兼容旧消息类型）
 */
async function handleReadLocalStorage(
  request: ReadLocalStorageRequest,
): Promise<MessageResponse<LocalStorageData[]>> {
  const { sourceUrl, keys } = request.payload;
  const unified = await handleReadStorage({
    type: MessageType.READ_STORAGE,
    payload: { sourceUrl, keys },
  });
  if (!unified.success || unified.data === undefined) {
    return {
      success: false,
      error: unified.error ?? "读取失败",
    };
  }
  const data: LocalStorageData[] = unified.data
    .filter((item) => item.source === "localStorage")
    .map((item) => ({ key: item.key, value: item.value }));
  const storedInfo: StoredLocalStorageInfo = {
    data,
    sourceUrl,
    timestamp: Date.now(),
  };
  await browser.storage.local.set({ lastReadLocalStorage: storedInfo });
  return { success: true, data };
}

/**
 * 写入 LocalStorage（兼容旧消息类型）
 */
async function handleWriteLocalStorage(
  request: WriteLocalStorageRequest,
): Promise<MessageResponse<{ okCount: number; failCount: number }>> {
  const { targetUrl, data } = request.payload;
  const items: UnifiedStorageItem[] = data.map((d) => ({
    key: d.key,
    value: d.value,
    source: "localStorage",
  }));
  const res = await handleWriteStorage({
    type: MessageType.WRITE_STORAGE,
    payload: { targetUrl, items, tabId: (await queryActiveTabInCurrentWindow())?.id },
  });
  if (!res.success || !res.data) {
    return res as MessageResponse<{ okCount: number; failCount: number }>;
  }
  return {
    success: true,
    data: {
      okCount: res.data.okCount,
      failCount: res.data.failCount,
    },
  };
}

/**
 * 统一读取：按 key 收集 localStorage / sessionStorage / cookie 的所有匹配
 */
async function handleReadStorage(
  request: ReadStorageRequest,
  compareOnly = false,
): Promise<MessageResponse<UnifiedStorageItem[]>> {
  const { sourceUrl, keys } = request.payload;

  try {

    const tab = await queryActiveTabInCurrentWindow();
    if (!tab?.id || !tab.url) {
      return { success: false, error: "未找到活动标签页" };
    }

    const hostErr = readSourceHostnameGuard(sourceUrl, tab.url);
    if (hostErr) return hostErr;

    if (tab.url !== sourceUrl) return { success: false, error: "页面已变化" };
    const expectedUrl = new URL(sourceUrl);

    const scriptResult = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (keyList: string[], expected: string) => {
        if (location.href !== expected) return null;
        const local: Record<string, string | null> = {};
        const session: Record<string, string | null> = {};
        for (const k of keyList) {
          local[k] = window.localStorage.getItem(k);
          session[k] = window.sessionStorage.getItem(k);
        }
        return { local, session };
      },
      args: [keys, sourceUrl],
      world: "MAIN",
    });

    if (!scriptResult[0]?.result) return { success: false, error: "读取失败或页面已变化" };
    const { local = {}, session = {} } =
      (scriptResult?.[0]?.result as {
        local?: Record<string, string | null>;
        session?: Record<string, string | null>;
      }) || {};

    const cookieMap: Record<string, CookieData> = {};
    const hasHost = await hasEffectiveHostPermission(expectedUrl);
    if (!hasHost) {
      console.warn(
        "[StorageDevTools][background] handleReadStorage: 主机权限未生效，已跳过 Cookie 读取",
        { origin: originMatchPatternForUrl(expectedUrl) },
      );
    }
    if (hasHost) {
      for (const name of keys) {
        const list = await browser.cookies.getAll({ url: sourceUrl, name });
        if (list.length > 0) {
          cookieMap[name] = chromeCookieToCookieData(list[0]);
        }
      }
    }

    const items: UnifiedStorageItem[] = [];
    for (const key of keys) {
      const localVal = local[key];
      if (localVal != null && localVal !== "") {
        items.push({ key, value: localVal, source: "localStorage" });
      }
      const sessionVal = session[key];
      if (sessionVal != null && sessionVal !== "") {
        items.push({ key, value: sessionVal, source: "sessionStorage" });
      }
      const cookie = cookieMap[key];
      if (cookie) {
        items.push({
          key,
          value: cookie.value,
          source: "cookie",
          cookieData: cookie,
        });
      }
    }

    if (compareOnly) return { success: true, data: items };
    const stored: StoredUnifiedInfo = {
      items,
      sourceUrl,
      timestamp: Date.now(),
    };
    await browser.storage.local.set({ lastReadUnified: stored });

    if (items.length === 0) {
      return { success: true, data: items };
    }

    try {
      let identity = extractIdentityFromStorageItems(items);
      const personInfoRes = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => window.localStorage.getItem("personInfo"),
        world: "MAIN",
      });
      const personInfoRaw = personInfoRes?.[0]?.result as string | null | undefined;
      let personInfoIdentity: typeof identity = null;
      if (typeof personInfoRaw === "string" && personInfoRaw.trim() !== "") {
        personInfoIdentity = extractIdentityFromPersonInfoRaw(personInfoRaw);
        identity = personInfoIdentity || identity;
      }
      if (!identity?.staffName) {
        let usernameCookieValue = cookieMap.username?.value;
        if (!usernameCookieValue && hasHost) {
          const usernameCookies = await browser.cookies.getAll({
            url: sourceUrl,
            name: "username",
          });
          usernameCookieValue = usernameCookies[0]?.value;
        }
        identity = applyUsernameCookieFallback(identity, usernameCookieValue);
      }

      const sourceHost = getUrlHostForLog(sourceUrl);
      const identityKey = identity?.staffCode || identity?.staffName || sourceHost;
      const record: ReadHistoryRecord = {
        id: getReadHistoryRecordId(sourceUrl, identityKey, keys),
        staffName: identity?.staffName || "",
        staffCode: identity?.staffCode || "",
        sourceUrl,
        timestamp: stored.timestamp,
        items,
        storageKeys: [...keys],
      };
      const result = await browser.storage.local.get("readHistory");
      const history = (result.readHistory || []) as ReadHistoryRecord[];
      const next = upsertReadHistory(history, record, 100);
      await browser.storage.local.set({
        readHistory: next, lastReadUnified: { ...stored, activeHistoryId: record.id },
      });
    } catch (error) {
      bgWarnDev(
        "[StorageDevTools][background] handleReadStorage: failed to save readHistory",
        error,
      );
    }

    return { success: true, data: items };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "读取失败",
    };
  }
}

/**
 * 写入或清理之前统一核对目标与权限。
 */
async function checkedTarget(targetUrl: string, tabId?: number) {
  const { config } = await browser.storage.sync.get("config");
  if (!writable(targetUrl, config)) throw new Error("生产环境或不支持的页面禁止修改");
  if (!await ensureEffectiveHostPermission(new URL(targetUrl))) {
    throw new Error("没有站点权限，操作已取消");
  }
  const tab = await queryActiveTabInCurrentWindow();
  if (!tab?.id || !sameTarget(tab, tabId, targetUrl)) {
    throw new Error("目标已变化，请重新打开扩展");
  }
  return tab.id;
}

async function handleWriteStorage(
  request: WriteStorageRequest,
): Promise<
  MessageResponse<{ okCount: number; failCount: number; cookieFailures?: string[] }>
> {
  const { targetUrl, items } = request.payload;

  try {
    if (!items?.length) {
      return { success: false, error: "没有可写入的数据" };
    }

    const tabId = await checkedTarget(targetUrl, request.payload.tabId);
    const url = new URL(targetUrl);

    const localEntries: [string, string][] = [];
    const sessionEntries: [string, string][] = [];
    const cookieItems: CookieData[] = [];

    for (const item of items) {
      if (item.source === "localStorage") {
        localEntries.push([item.key, item.value]);
      } else if (item.source === "sessionStorage") {
        sessionEntries.push([item.key, item.value]);
      } else if (item.source === "cookie" && item.cookieData) {
        cookieItems.push(item.cookieData);
      }
    }

    if (
      localEntries.length === 0 &&
      sessionEntries.length === 0 &&
      cookieItems.length === 0
    ) {
      return {
        success: false,
        error: "没有可识别的写入项（请检查每条数据的 source）",
      };
    }

    if (localEntries.length + sessionEntries.length + cookieItems.length !== items.length) {
      return { success: false, error: "数据不完整，请重新读取" };
    }
    if (cookieItems.some(c => c.expirationDate !== undefined && c.expirationDate <= Date.now() / 1000)) {
      return { success: false, error: "存在过期 Cookie，请重新读取或自选有效项" };
    }
    if (request.payload.reset) {
      for (const area of WRITE_STORAGE_AREAS) {
        await executeStorageClearAll(tabId, area, targetUrl);
      }
    }

    let okCount = 0;
    const cookieFailures: string[] = [];
    for (const area of WRITE_STORAGE_AREAS) {
      const entries = area === "local" ? localEntries : sessionEntries;
      if (!entries.length) continue;
      const result = await executeStorageBatchWrite(tabId, entries, area, targetUrl);
      okCount += result.ok.length;
      if (result.fail.length) cookieFailures.push(area + " 写入失败 " + result.fail.length + " 项");
    }
    if (cookieItems.length > 0) {
      if (!sameTarget(await queryActiveTabInCurrentWindow(), tabId, targetUrl)) {
        return { success: false, error: "目标已变化，已停止后续写入" };
      }
      const { successCount } = await setCookiesOnUrl(url, cookieItems);
      okCount += successCount;
      if (successCount < cookieItems.length) cookieFailures.push("Cookie 写入未全部通过回读");
    }
    const failCount = items.length - okCount;
    if (okCount === 0) {
      const detail =
        cookieFailures.length > 0 ? cookieFailures.join("; ") : undefined;
      return {
        success: false,
        error: detail || `写入失败：成功 0 条，失败 ${failCount} 条`,
        data: { okCount, failCount, cookieFailures },
      };
    }

    return {
      success: true,
      data: { okCount, failCount, cookieFailures },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "写入失败",
    };
  }
}

/**
 * 单独清理当前页面的 localStorage 和 Cookie
 */
async function handleClearStorage(
  request: ClearStorageRequest,
): Promise<MessageResponse<{ okCount: number; failCount: number; cookieFailures?: string[] }>> {
  const { targetUrl, items } = request.payload;

  try {
    if (!items?.length) {
      return { success: false, error: "没有可清除的数据" };
    }

    const tabId = await checkedTarget(targetUrl, request.payload.tabId);
    await executeStorageClearAll(tabId, "local", targetUrl);
    if (!sameTarget(await queryActiveTabInCurrentWindow(), tabId, targetUrl)) {
      return { success: false, error: "页面已变化，已停止清除" };
    }
    const { successCount, errors } = await removeAllCookiesOnUrl(targetUrl);
    const okCount = successCount + 1;
    const failCount = errors.length;
    const cookieFailures = failCount ? ["部分 Cookie 清理失败"] : [];
    return {
      success: true,
      data: { okCount, failCount, cookieFailures },
    };
  } catch (error) {
    console.error("Error in handleClearStorage:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "清除失败",
    };
  }
}

/**
 * Get configuration
 */
async function handleGetConfig(): Promise<MessageResponse<StorageConfig>> {
  try {
    const result = await browser.storage.sync.get("config");
    const config = result.config || DEFAULT_STORAGE_CONFIG;

    return {
      success: true,
      data: config,
    };
  } catch (error) {
    console.error("Error getting config:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to get config",
    };
  }
}

/**
 * Save configuration
 */
async function handleSaveConfig(
  request: SaveConfigRequest,
): Promise<MessageResponse<StorageConfig>> {
  const config = request.payload;

  try {
    const keys = config.storageKeys || (config as any).cookieNames || [];
    if (!keys || keys.length === 0) {
      return {
        success: false,
        error: "At least one storage key is required",
      };
    }

    config.updatedAt = Date.now();
    if (!config.storageKeys && (config as any).cookieNames) {
      config.storageKeys = (config as any).cookieNames;
      delete (config as any).cookieNames;
    }

    // 配置页已移除环境编辑，保存其他设置时保留既有站点记录。
    const previous = (await browser.storage.sync.get("config")).config as
      StorageConfig | undefined;
    const savedConfig = { ...config, environments: previous?.environments };
    if (savedConfig.environments === undefined) delete savedConfig.environments;
    await browser.storage.sync.set({ config: savedConfig });

    await updateConfigHistory(savedConfig);

    return {
      success: true,
      data: savedConfig,
    };
  } catch (error) {
    console.error("Error saving config:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to save config",
    };
  }
}

/**
 * 更新配置历史
 * - 仅使用 browser.storage.local 存储
 * - 保留最近 20 条，按最近使用排序
 */
async function updateConfigHistory(config: StorageConfig): Promise<void> {
  try {
    const result = await browser.storage.local.get("configHistory");
    let history = result.configHistory || [];

    history = history.filter(
      (item: TableItem) =>
        item.type !== config.storageType ||
        item.content !== config.storageKeys.join(","),
    );

    const storageType: StorageType = (config.storageType || DEFAULT_TYPE) as StorageType;
    const newItem: TableItem = {
      type: storageType,
      content: config.storageKeys.join(","),
      createdAt: dayjs().format("YYYY:MM HH:mm:ss"),
    };
    history.unshift(newItem);

    history = history.slice(0, 20);

    await browser.storage.local.set({ configHistory: history });
  } catch (error) {
    console.error("Error updating config history:", error);
  }
}
