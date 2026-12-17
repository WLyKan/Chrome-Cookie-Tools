import { useEffect, useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Toaster, toast } from "@/components/ui/toast";
import { ConfigTab } from "./ConfigTab";
import { OperationTab } from "./OperationTab";
import { ExternalLink, Settings, Users, Sun, Moon } from "lucide-react";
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
  const [dark, setDark] = useState(() => {
    const saved = localStorage.getItem("theme");
    return saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  });
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
  }, [dark]);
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
    <div className="extension-popup relative flex h-[600px] w-[520px] flex-col overflow-hidden bg-background text-foreground">
      <Toaster />
      <div className="min-h-0 flex-1">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="flex h-full flex-col gap-0">
          <header className="flex h-14 shrink-0 items-center gap-3 border-b px-4">
            <button title={`打开官网 · v${currentVersion}`} onClick={openProductSite}
              className="flex items-center gap-2 text-sm font-semibold">
              <img src="/icons/256.png" alt="" width={26} /> Storage Dev Tools
              {isDev && <span className="text-xs text-amber-600">DEV</span>}
              <ExternalLink size={12} className="text-muted-foreground" />
            </button>
            <TabsList className="ml-auto">
              <TabsTrigger value="operation" className="hover:bg-accent data-[state=active]:hover:bg-accent"><Users size={15} />账号工作台</TabsTrigger>
              <TabsTrigger value="config" className="hover:bg-accent data-[state=active]:hover:bg-accent"><Settings size={15} />配置</TabsTrigger>
            </TabsList>
            <button aria-label="切换主题" onClick={() => {
              localStorage.setItem("theme", dark ? "light" : "dark");
              setDark(!dark);
            }}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
          </header>
          <TabsContent
            value="operation"
            className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden focus-visible:outline-none"
          >
            <OperationTab onMissingStorageKeys={() => setActiveTab("config")} />
          </TabsContent>

          <TabsContent
            value="config"
            className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden focus-visible:outline-none"
          >
            <ConfigTab onConfigSaved={() => setActiveTab("operation")} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

export default App;
