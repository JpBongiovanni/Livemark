(function() {
	//#region streampost/src/offscreen/speech.ts
	var SpeechRec = window.webkitSpeechRecognition || window.SpeechRecognition;
	var rec = null;
	var wantOn = false;
	var lastPartialSent = "";
	function post(msg) {
		chrome.runtime.sendMessage(msg).catch(() => void 0);
	}
	function start() {
		wantOn = true;
		if (!SpeechRec) {
			post({
				type: "VOICE_STATUS",
				listening: false,
				error: "Speech recognition is not available in this Chrome."
			});
			return;
		}
		if (rec) {
			try {
				rec.start();
			} catch {}
			return;
		}
		rec = new SpeechRec();
		rec.continuous = true;
		rec.interimResults = true;
		rec.lang = navigator.language || "en-US";
		rec.onresult = (event) => {
			let interim = "";
			let finals = "";
			for (let i = event.resultIndex; i < event.results.length; i++) {
				const piece = event.results[i][0]?.transcript || "";
				if (event.results[i].isFinal) finals += `${piece} `;
				else interim += piece;
			}
			const finalText = finals.replace(/\s+/g, " ").trim();
			const interimText = interim.replace(/\s+/g, " ").trim();
			if (finalText) post({
				type: "VOICE_FINAL",
				text: finalText
			});
			if (interimText && interimText !== lastPartialSent) {
				lastPartialSent = interimText;
				post({
					type: "VOICE_PARTIAL",
					text: interimText
				});
			}
		};
		rec.onerror = (event) => {
			if (event.error === "no-speech" || event.error === "aborted") return;
			post({
				type: "VOICE_STATUS",
				listening: false,
				error: event.error === "not-allowed" ? "Microphone permission denied. Allow mic for Livemark in Chrome site settings." : event.error
			});
		};
		rec.onend = () => {
			if (!wantOn) {
				post({
					type: "VOICE_STATUS",
					listening: false
				});
				return;
			}
			window.setTimeout(() => {
				if (!wantOn || !rec) return;
				try {
					rec.start();
					post({
						type: "VOICE_STATUS",
						listening: true,
						error: ""
					});
				} catch {}
			}, 250);
		};
		try {
			rec.start();
			post({
				type: "VOICE_STATUS",
				listening: true,
				error: ""
			});
		} catch (err) {
			post({
				type: "VOICE_STATUS",
				listening: false,
				error: String(err)
			});
		}
	}
	function stop() {
		wantOn = false;
		lastPartialSent = "";
		try {
			rec?.stop();
		} catch {}
		rec = null;
		post({
			type: "VOICE_STATUS",
			listening: false,
			error: ""
		});
	}
	chrome.runtime.onMessage.addListener((msg) => {
		if (msg?.type === "VOICE_START") start();
		if (msg?.type === "VOICE_STOP") stop();
	});
	start();
	//#endregion
})();
