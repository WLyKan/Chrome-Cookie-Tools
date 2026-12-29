import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Toaster, toast } from "@/components/ui/toast";
import { ConfigTab } from "./ConfigTab";
import { OperationTab } from "./OperationTab";
import { ExternalLink, Settings, Users, Sun, Moon, Palette, Play, SlidersHorizontal } from "lucide-react";
import { AppearanceCenter, useAppearance } from "./AppearanceCenter";
import { isSplit } from "./appearance";
import { MessageType, type MessageResponse, type ExtensionUpdateInfo } from "@/types";

const UPDATE_CHECK_CACHE_KEY = "extensionUpdateCache";
const UPDATE_PROMPT_STATE_KEY = "extensionUpdatePromptState";
const UPDATE_CHECK_COOLDOWN_MS = 6 * 60 * 60 * 1000;

interface ExtensionUpdateCache {
  checkedAt: number;
  latestVersion: string;
}

interface ExtensionUpdatePromptState {
  lastPromptDate: string;
  lastPromptVersion: string;
}

function getCurrentDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function App() {
  const [activeTab, setActiveTab] = useState("operation");
  const isDev = import.meta.env.DEV;
  const appearance = useAppearance();
  const { skin, dark, chooseMode } = appearance;
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const pages = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = pages.current?.animate([{ opacity: 0.65 }, { opacity: 1 }], { duration: 150 });
    return () => animation?.cancel();
  }, [skin]);
  const legacy = skin === "legacy";
  const modern = skin !== "classic" && !legacy;
  const currentVersion = chrome.runtime.getManifest().version;

  const openProductSite = () => {
    void browser.tabs.create({
      url: "https://wlykan.github.io/Chrome-Cookie-Tools/",
    });
  };

  useEffect(() => {
    let disposed = false;

    const checkExtensionUpdate = async () => {
      try {
        const result = await browser.storage.local.get(UPDATE_CHECK_CACHE_KEY);
        const cache = result[UPDATE_CHECK_CACHE_KEY] as ExtensionUpdateCache | undefined;
        if (!isDev && cache && Date.now() - cache.checkedAt < UPDATE_CHECK_COOLDOWN_MS) {
          return;
        }

        const response = (await browser.runtime.sendMessage({
          type: MessageType.CHECK_EXTENSION_UPDATE,
        })) as MessageResponse<ExtensionUpdateInfo>;

        if (!response.success || !response.data) {
          if (isDev && response.error) {
            toast.warning(response.error);
          }
          return;
        }

        await browser.storage.local.set({
          [UPDATE_CHECK_CACHE_KEY]: {
            checkedAt: response.data.checkedAt,
            latestVersion: response.data.latestVersion,
          } satisfies ExtensionUpdateCache,
        });

        if (!response.data.hasUpdate || disposed) {
          return;
        }

        if (!isDev) {
          const promptResult = await browser.storage.local.get(UPDATE_PROMPT_STATE_KEY);
          const promptState = promptResult[
            UPDATE_PROMPT_STATE_KEY
          ] as ExtensionUpdatePromptState | undefined;
          const today = getCurrentDateKey();

          if (
            promptState &&
            promptState.lastPromptDate === today &&
            promptState.lastPromptVersion === response.data.latestVersion
          ) {
            return;
          }

          await browser.storage.local.set({
            [UPDATE_PROMPT_STATE_KEY]: {
              lastPromptDate: today,
              lastPromptVersion: response.data.latestVersion,
            } satisfies ExtensionUpdatePromptState,
          });
        }

        toast.extensionUpdateNotice({
          currentVersion: response.data.currentVersion,
          latestVersion: response.data.latestVersion,
          releaseUrl: response.data.releaseUrl,
        });
      } catch (error) {
        if (isDev) {
          toast.warning(
            error instanceof Error ? `更新检查失败：${error.message}` : "更新检查失败",
          );
        }
      }
    };

    void checkExtensionUpdate();
    return () => {
      disposed = true;
    };
  }, [isDev]);

  return (
    <div data-skin={skin} data-modern={modern} data-split={isSplit(skin)}
      className="extension-popup relative flex h-[600px] w-[520px] flex-col overflow-hidden bg-background text-foreground">
      <Toaster />
      <div ref={pages} className="popup-pages min-h-0 flex-1">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="flex h-full flex-col gap-0">
          <header className="popup-header">
            <button className="product-link" title={`打开官网 · v${currentVersion}`} onClick={openProductSite}>
              {modern ? <span aria-hidden className="product-mark"><i /><i /><i /></span> :
                <img src="/icons/256.png" alt="" width={legacy ? 40 : 26} />}
              <span className="min-w-0 truncate">Storage Dev Tools
                {isDev && <span className="ml-1 text-xs text-amber-600">DEV</span>}
                {legacy && <small>在当前站点读取存储并写回，便于联调与迁移（v{currentVersion}）</small>}
              </span>
              {!modern && <ExternalLink size={12} />}
            </button>
            <TabsList className="popup-tabs" aria-label="插件功能">
              <TabsTrigger value="operation">
                {legacy ? <Play size={15} /> : <Users size={15} />}
                {legacy ? "操作" : "账号工作台"}
              </TabsTrigger>
              <TabsTrigger value="config">
                {modern ? <SlidersHorizontal size={16} /> : <Settings size={15} />}配置
              </TabsTrigger>
            </TabsList>
            <div className="appearance-buttons">
              <button title="外观中心" aria-label="外观中心" aria-haspopup="dialog"
                aria-expanded={appearanceOpen} onClick={() => setAppearanceOpen(true)}>
                <Palette size={17} />
              </button>
              <button title={dark ? "切换到浅色" : "切换到深色"} aria-label="切换主题"
                onClick={() => chooseMode(dark ? "light" : "dark")}>
                {dark ? <Sun size={17} /> : <Moon size={17} />}
              </button>
            </div>
          </header>
          <TabsContent
            value="operation"
            className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden focus-visible:outline-none"
          >
            <OperationTab skin={skin} appearanceOpen={appearanceOpen} onMissingStorageKeys={() => setActiveTab("config")} />
          </TabsContent>

          <TabsContent
            value="config"
            className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden focus-visible:outline-none"
          >
            <ConfigTab onConfigSaved={() => setActiveTab("operation")} />
          </TabsContent>
        </Tabs>
      </div>
      {appearanceOpen && <AppearanceCenter {...appearance} close={() => setAppearanceOpen(false)} />}
    </div>
  );
}

export default App;
