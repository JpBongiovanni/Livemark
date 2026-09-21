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
    function getContexts(filter: { contextTypes: string[] }): Promise<{ contextType: string }[]>;
    function getURL(path: string): string;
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
    function create(opts: { url: string }): Promise<Tab>;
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
    function getAll(): Promise<{ name?: string; shortcut?: string; description?: string }[]>;
  }
  namespace scripting {
    function executeScript(opts: {
      target: { tabId: number };
      files: string[];
      world?: string;
    }): Promise<unknown>;
  }
  namespace offscreen {
    function createDocument(opts: {
      url: string;
      reasons: string[];
      justification: string;
    }): Promise<void>;
    function closeDocument(): Promise<void>;
  }
}

declare const chrome: typeof chrome;
