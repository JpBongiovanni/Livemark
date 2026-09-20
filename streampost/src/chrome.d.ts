declare namespace chrome {
  namespace runtime {
    const lastError: { message?: string } | undefined;
    function sendMessage(message: unknown): Promise<unknown>;
    function sendMessage(message: unknown, responseCallback: (response: unknown) => void): void;
    const onMessage: {
      addListener(
        cb: (
          message: any,
          sender: { tab?: { id?: number } },
          sendResponse: (r?: unknown) => void,
        ) => boolean | void,
      ): void;
    };
    const onInstalled: { addListener(cb: () => void): void };
  }
  namespace storage {
    interface StorageArea {
      get(keys?: string | string[] | null): Promise<Record<string, any>>;
      set(items: Record<string, unknown>): Promise<void>;
    }
    const local: StorageArea;
    const onChanged: { addListener(cb: () => void): void };
  }
  namespace tabs {
    interface Tab {
      id?: number;
      url?: string;
      title?: string;
      active?: boolean;
    }
    function query(q: Record<string, unknown>): Promise<Tab[]>;
    function query(q: Record<string, unknown>, cb: (tabs: Tab[]) => void): void;
    function sendMessage(tabId: number, message: unknown): Promise<unknown>;
    const onRemoved: { addListener(cb: (tabId: number) => void): void };
  }
  namespace sidePanel {
    function open(opts: { tabId: number }): Promise<void>;
    function setPanelBehavior(opts: { openPanelOnActionClick: boolean }): Promise<void>;
  }
  namespace action {
    const onClicked: { addListener(cb: (tab: { id?: number }) => void): void };
  }
  namespace commands {
    const onCommand: { addListener(cb: (command: string) => void): void };
  }
}

declare const chrome: typeof chrome;
