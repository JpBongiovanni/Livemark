/**
 * MV3 service worker. Routes hotkeys, opens the side panel, tracks last video per tab.
 * Owns the offscreen speech listener so mic titles keep working if the panel closes.
 */

import type { RuntimeMessage } from '../shared/types';
import { saveOptions, saveVoice } from '../shared/storage';

const lastVideoByTab = new Map<number, string>();
const OFFSCREEN_URL = 'offscreen/index.html';

async function ensureOffscreen(): Promise<void> {
  try {
    const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
    if (contexts.length) return;
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_URL,
      reasons: ['USER_MEDIA'],
      justification: 'Listen to the streamer microphone for mark titles and voice transcript.',
    });
  } catch (err) {
    console.debug('[Livemark] offscreen', err);
  }
}

async function startVoice(): Promise<void> {
  await saveOptions({ voiceTitles: true });
  await saveVoice({ enabled: true, error: '' });
  await ensureOffscreen();
  chrome.runtime.sendMessage({ type: 'VOICE_START' } satisfies RuntimeMessage).catch(() => undefined);
}

async function stopVoice(): Promise<void> {
  await saveOptions({ voiceTitles: false });
  await saveVoice({ enabled: false, listening: false, interim: '', error: '' });
  chrome.runtime.sendMessage({ type: 'VOICE_STOP' } satisfies RuntimeMessage).catch(() => undefined);
  try {
    await chrome.offscreen.closeDocument();
  } catch {
    /* none */
  }
}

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
    if (msg?.type === 'VOICE_ENABLE') {
      await startVoice();
      sendResponse({ ok: true });
      return;
    }
    if (msg?.type === 'VOICE_DISABLE') {
      await stopVoice();
      sendResponse({ ok: true });
      return;
    }
    if (msg?.type === 'VOICE_PARTIAL') {
      await saveVoice({ interim: msg.text, listening: true, error: '' });
      sendResponse({ ok: true });
      return;
    }
    if (msg?.type === 'VOICE_FINAL') {
      await saveVoice({ lastFinal: msg.text, lastFinalAtMs: Date.now(), interim: '', listening: true, error: '' });
      await sendToYoutube({ type: 'INGEST_SPEECH', text: msg.text });
      sendResponse({ ok: true });
      return;
    }
    if (msg?.type === 'VOICE_STATUS') {
      await saveVoice({ listening: msg.listening, error: msg.error || '' });
      sendResponse({ ok: true });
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
