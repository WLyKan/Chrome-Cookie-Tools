import { CheckCircle2, Info, TriangleAlert, X, XCircle } from "lucide-react";
import type { CSSProperties } from "react";
import {
  Toaster as HotToaster,
  toast as hotToast,
  type ToastOptions,
} from "react-hot-toast";

const BASE_TOAST_STYLE: CSSProperties = {
  width: "fit-content",
  maxWidth: "400px",
  padding: "6px 10px",
  borderRadius: "var(--radius)",
  border: "1px solid var(--border)",
  background: "var(--popover)",
  color: "var(--popover-foreground)",
  fontSize: "12px",
};

const DEFAULT_OPTIONS: ToastOptions = {
  duration: 3000,
  position: "top-right",
  style: BASE_TOAST_STYLE,
};

const EXTENSION_UPDATE_TOAST_ID = "extension-update-notice";

interface ExtensionUpdateNoticeToastOptions {
  currentVersion: string;
  latestVersion: string;
  releaseUrl?: string;
}

export function Toaster() {
  return (
    <HotToaster
      position="top-right"
      gutter={8}
      containerStyle={{
        top: "0.75rem",
        bottom: "5.75rem",
      }}
      toastOptions={DEFAULT_OPTIONS}
    />
  );
}

function feedback(message: string, icon: React.ReactElement, duration = Infinity) {
  const persistent = duration === Infinity;
  hotToast(t => (
    <div className="flex items-center gap-2">
      <span className="max-h-24 overflow-auto break-all leading-5">{message}</span>
      {persistent && (
        <button type="button" aria-label="关闭提示" className="shrink-0 rounded p-1 hover:bg-muted"
          onClick={() => hotToast.dismiss(t.id)}>
          <X size={14} />
        </button>
      )}
    </div>
  ), {
    id: "operation-feedback",
    position: "bottom-center",
    duration,
    removeDelay: 250,
    icon,
    ariaProps: persistent ? { role: "alert", "aria-live": "assertive" } : { role: "status", "aria-live": "polite" },
    style: { ...BASE_TOAST_STYLE, pointerEvents: persistent ? "auto" : "none" },
  });
}

export const toast = {
  success: (message: string, duration = 2000) =>
    feedback(message, <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />, duration),
  error: (message: string) =>
    feedback(message, <XCircle className="size-4 shrink-0 text-red-500" />),
  info: (message: string) =>
    feedback(message, <Info className="size-4 shrink-0 text-blue-500" />, 2000),
  warning: (message: string) =>
    feedback(message, <TriangleAlert className="size-4 shrink-0 text-amber-500" />),
  extensionUpdateNotice: ({
    currentVersion,
    latestVersion,
    releaseUrl,
  }: ExtensionUpdateNoticeToastOptions) =>
    hotToast.custom(
      (toastItem) => (
        <div className="w-[320px] rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate">
              发现新版本 v{latestVersion}（当前 v{currentVersion}）
            </span>
            <div className="flex shrink-0 items-center gap-1">
              {releaseUrl && (
                <button
                  type="button"
                  className="cursor-pointer rounded border border-blue-300 bg-white px-2 py-0.5 text-[11px] transition-colors duration-200 hover:bg-blue-100"
                  onClick={() => {
                    void browser.tabs.create({ url: releaseUrl });
                    hotToast.dismiss(toastItem.id);
                  }}
                >
                  查看
                </button>
              )}
              <button
                type="button"
                className="cursor-pointer rounded px-1 text-[11px] transition-colors duration-200 hover:bg-blue-100"
                onClick={() => hotToast.dismiss(toastItem.id)}
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      ),
      {
        id: EXTENSION_UPDATE_TOAST_ID,
        duration: Number.POSITIVE_INFINITY,
        position: "top-right",
      },
    ),
  dismiss: (toastId?: string) => hotToast.dismiss(toastId),
};
