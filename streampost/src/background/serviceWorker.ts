/**
 * MV3 service worker. Routes hotkeys, opens the side panel, tracks last video per tab.
 * No persistent page.
 */

import type { RuntimeMessage } from '../shared/types';

const lastVideoByTab = new Map<number, string>();

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

chrome.action.onClicked.addListener((tab) => {
  if (tab.id != null) void openPanel(tab.id);
});

async function openPanel(tabId: number): Promise<void> {
  try {
    await chrome.sidePanel.open({ tabId });
  } catch (err) {
    console.debug('[Livemark] sidePanel.open', err);
  }
}

async function youtubeTab(): Promise<chrome.tabs.Tab | undefined> {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (active?.id != null && active.url?.includes('youtube.com')) return active;
  const all = await chrome.tabs.query({ url: ['https://www.youtube.com/*', 'https://youtube.com/*'] });
  return all.find((t) => t.active) ?? all[0];
}

async function sendToYoutube(message: RuntimeMessage): Promise<unknown> {
  const tab = await youtubeTab();
  if (!tab?.id) return { ok: false, error: 'no-youtube-tab' };
  try {
    return await chrome.tabs.sendMessage(tab.id, message);
  } catch (err) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['caption-bridge.js'],
        world: 'MAIN',
      });
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js'],
      });
      return await chrome.tabs.sendMessage(tab.id, message);
    } catch (inner) {
      console.debug('[Livemark] tab message', err, inner);
      return { ok: false, error: String(inner) };
    }
  }
}

chrome.commands.onCommand.addListener((command) => {
  void (async () => {
    const tab = await youtubeTab();
    if (command === 'save-mark') {
      if (tab?.id != null) await openPanel(tab.id);
      await sendToYoutube({ type: 'MARK_NOW', source: 'hotkey' });
      chrome.runtime.sendMessage({ type: 'FOCUS_MARK_INPUT' } satisfies RuntimeMessage).catch(() => undefined);
    }
    if (command === 'open-panel') {
      if (tab?.id != null) await openPanel(tab.id);
    }
  })();
});

chrome.runtime.onMessage.addListener((msg: RuntimeMessage, sender, sendResponse) => {
  void (async () => {
    if (msg?.type === 'OPEN_SIDEPANEL') {
      const tabId = sender.tab?.id ?? (await youtubeTab())?.id;
      if (tabId != null) await openPanel(tabId);
      sendResponse({ ok: true });
      return;
    }
    if (msg?.type === 'MARK_NOW' || msg?.type === 'SAVE_MARK') {
      const result = await sendToYoutube(msg);
      sendResponse(result ?? { ok: true });
      return;
    }
    if (msg?.type === 'GET_TAB_CONTEXT' || msg?.type === 'PING') {
      const result = await sendToYoutube(msg);
      sendResponse(result);
      return;
    }
    if (msg?.type === 'SESSION_ENDED' && sender.tab?.id != null) {
      lastVideoByTab.set(sender.tab.id, msg.videoId);
    }
    if (msg?.type === 'TAB_CONTEXT' && sender.tab?.id != null && msg.videoId) {
      lastVideoByTab.set(sender.tab.id, msg.videoId);
    }
    sendResponse({ ok: true });
  })();
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  lastVideoByTab.delete(tabId);
});
