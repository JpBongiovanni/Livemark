(function() {
	//#region streampost/src/content/captionBridge.ts
	var SELECTORS = [
		".ytp-caption-segment",
		".caption-visual-line",
		"span.captions-text",
		".captions-text",
		".ytp-caption-window-container",
		".caption-window",
		".ytp-caption-window-rollup",
		"#movie_player [aria-live]"
	];
	function captionText() {
		const seen = /* @__PURE__ */ new Set();
		const parts = [];
		for (const sel of SELECTORS) document.querySelectorAll(sel).forEach((n) => {
			const t = (n.textContent || "").replace(/\s+/g, " ").trim();
			if (t && !seen.has(t)) {
				seen.add(t);
				parts.push(t);
			}
		});
		return parts.sort((a, b) => b.length - a.length)[0] || "";
	}
	function ccOn() {
		if (document.querySelector(".ytp-subtitles-button[aria-pressed=\"true\"]")) return true;
		if (document.querySelector(".ytp-caption-window-container, .caption-window, [id^=\"caption-window\"]")) return true;
		return false;
	}
	function trackUrl() {
		try {
			const fromPlayer = document.getElementById("movie_player")?.getPlayerResponse?.();
			const fromWindow = window.ytInitialPlayerResponse;
			const tracks = (fromPlayer ?? fromWindow)?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
			if (!Array.isArray(tracks) || !tracks.length) return "";
			return (tracks.find((t) => t.kind === "asr" && t.baseUrl) ?? tracks.find((t) => t.baseUrl))?.baseUrl || "";
		} catch {
			return "";
		}
	}
	function publish() {
		let node = document.getElementById("livemark-bridge");
		if (!node) {
			node = document.createElement("div");
			node.id = "livemark-bridge";
			node.setAttribute("hidden", "");
			node.style.display = "none";
			document.documentElement.appendChild(node);
		}
		node.dataset.cc = ccOn() ? "1" : "0";
		node.dataset.text = captionText();
		node.dataset.track = trackUrl();
	}
	publish();
	window.setInterval(publish, 350);
	//#endregion
})();
