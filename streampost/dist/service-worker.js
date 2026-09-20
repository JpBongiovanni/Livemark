(function() {
	//#region streampost/src/background/serviceWorker.ts
	var lastVideoByTab = /* @__PURE__ */ new Map();
	chrome.runtime.onInstalled.addListener(() => {
		chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
	});
	chrome.action.onClicked.addListener((tab) => {
		if (tab.id != null) openPanel(tab.id);
	});
	async function openPanel(tabId) {
		try {
			await chrome.sidePanel.open({ tabId });
		} catch (err) {
			console.debug("[Livemark] sidePanel.open", err);
		}
	}
	async function youtubeTab() {
		const [active] = await chrome.tabs.query({
			active: true,
			currentWindow: true
		});
		if (active?.id != null && active.url?.includes("youtube.com")) return active;
		const all = await chrome.tabs.query({ url: ["https://www.youtube.com/*", "https://youtube.com/*"] });
		return all.find((t) => t.active) ?? all[0];
	}
	async function sendToYoutube(message) {
		const tab = await youtubeTab();
		if (!tab?.id) return {
			ok: false,
			error: "no-youtube-tab"
		};
		try {
			return await chrome.tabs.sendMessage(tab.id, message);
		} catch (err) {
			try {
				await chrome.scripting.executeScript({
					target: { tabId: tab.id },
					files: ["caption-bridge.js"],
					world: "MAIN"
				});
				await chrome.scripting.executeScript({
					target: { tabId: tab.id },
					files: ["content.js"]
				});
				return await chrome.tabs.sendMessage(tab.id, message);
			} catch (inner) {
				console.debug("[Livemark] tab message", err, inner);
				return {
					ok: false,
					error: String(inner)
				};
			}
		}
	}
	chrome.commands.onCommand.addListener((command) => {
		(async () => {
			const tab = await youtubeTab();
			if (command === "save-mark") {
				if (tab?.id != null) await openPanel(tab.id);
				await sendToYoutube({
					type: "MARK_NOW",
					source: "hotkey"
				});
				chrome.runtime.sendMessage({ type: "FOCUS_MARK_INPUT" }).catch(() => void 0);
			}
			if (command === "open-panel") {
				if (tab?.id != null) await openPanel(tab.id);
			}
		})();
	});
	chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
		(async () => {
			if (msg?.type === "OPEN_SIDEPANEL") {
				const tabId = sender.tab?.id ?? (await youtubeTab())?.id;
				if (tabId != null) await openPanel(tabId);
				sendResponse({ ok: true });
				return;
			}
			if (msg?.type === "MARK_NOW" || msg?.type === "SAVE_MARK") {
				sendResponse(await sendToYoutube(msg) ?? { ok: true });
				return;
			}
			if (msg?.type === "GET_TAB_CONTEXT" || msg?.type === "PING") {
				sendResponse(await sendToYoutube(msg));
				return;
			}
			if (msg?.type === "SESSION_ENDED" && sender.tab?.id != null) lastVideoByTab.set(sender.tab.id, msg.videoId);
			if (msg?.type === "TAB_CONTEXT" && sender.tab?.id != null && msg.videoId) lastVideoByTab.set(sender.tab.id, msg.videoId);
			sendResponse({ ok: true });
		})();
		return true;
	});
	chrome.tabs.onRemoved.addListener((tabId) => {
		lastVideoByTab.delete(tabId);
	});
	//#endregion
})();
