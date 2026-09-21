import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  Captions,
  Clock,
  Download,
  Keyboard,
  ListOrdered,
  Mic,
  MonitorPlay,
  Puzzle,
  Radio,
  SlidersHorizontal,
  TriangleAlert,
} from "lucide-react";
import { AppHeader, UNPACKED_ZIP_URL } from "@/components/studio/app-header";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { id: "overview", label: "What it is" },
  { id: "studio", label: "Studio" },
  { id: "marks", label: "Marks" },
  { id: "captions", label: "Captions" },
  { id: "voice", label: "Voice titles" },
  { id: "offset", label: "VOD clock" },
  { id: "exports", label: "Exports" },
  { id: "shortcuts", label: "Shortcuts" },
  { id: "extension", label: "Chrome extension" },
  { id: "options", label: "Options" },
  { id: "limits", label: "Limits" },
] as const;

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-6 items-center rounded-sm border border-border bg-subtle px-1.5 font-mono text-[11px] font-medium text-foreground">
      {children}
    </kbd>
  );
}

function useActiveSection() {
  const [active, setActive] = useState<string>(SECTIONS[0].id);

  useEffect(() => {
    const elements = SECTIONS.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => Boolean(el),
    );
    if (!elements.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        const id = visible[0]?.target.id;
        if (id) setActive(id);
      },
      { rootMargin: "-18% 0px -70% 0px", threshold: [0, 0.25, 1] },
    );

    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return active;
}

export function HelpPage() {
  const active = useActiveSection();

  return (
    <div className="min-h-dvh bg-background">
      <AppHeader />
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-faint">
            On this page
          </p>
          <nav
            aria-label="Help sections"
            className="mt-3 flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0"
          >
            {SECTIONS.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className={cn(
                  "shrink-0 rounded-sm px-2.5 py-1.5 text-sm transition-colors duration-150",
                  active === s.id
                    ? "bg-subtle text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {s.label}
              </a>
            ))}
          </nav>
        </aside>

        <article className="min-w-0 max-w-3xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-faint">
            Reference
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            How Livemark works
          </h1>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            Owner-only YouTube Live post-production. Save timestamp marks while you
            stream, keep live captions in the background, then export chapters, a
            transcript, SBV, and SRT when the broadcast ends.
          </p>
          <div className="mt-5">
            <Button asChild>
              <Link to="/">Open the studio</Link>
            </Button>
          </div>

          <aside
            className="mt-8 rounded-xl border border-warn/40 bg-warn/10 p-4 sm:p-5"
            aria-labelledby="vod-clock-warning"
          >
            <p
              id="vod-clock-warning"
              className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-warn"
            >
              <TriangleAlert className="size-4 shrink-0" aria-hidden />
              Before you export
            </p>
            <h2 className="mt-2 text-lg font-semibold tracking-tight text-foreground">
              Live time is not VOD time
            </h2>
            <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
              YouTube’s live player clock is not the clock on the processed replay.
              The VOD often trims the start. DVR windows drift. Captions keep
              whatever time was running while you were live. If you download SBV
              or copy chapters without aligning, every timestamp will be wrong —
              and the error does not stay at a few seconds. It holds for the
              whole video.
            </p>
            <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
              Do not guess with ±5s. After the replay is ready, pick one moment
              you marked live, scrub the VOD to that frame, and Align. Every
              chapter and caption, including SBV, then moves by that same amount.
            </p>
            <p className="mt-3">
              <a
                href="#offset"
                className="text-sm font-medium text-paper underline-offset-4 hover:underline"
              >
                How to align
              </a>
            </p>
          </aside>

          <Section
            id="overview"
            icon={Radio}
            title="What it is"
            kicker="01"
          >
            <p>
              Livemark is a Chrome side panel for the channel owner. During a
              live you hit a hotkey (or tap Save mark) and a timestamp plus title
              is stored against the current session. If live captions are on, cue
              text is captured silently from the player. Nothing is posted to
              YouTube automatically — you copy or download files and paste them
              into the VOD yourself.
            </p>
            <p>
              This site is a studio that uses the same exporters as the extension.
              You can practice the full path here without loading the unpacked
              build. v1 is owner-only. Storage and the session model are already
              shaped so a later mod/editor mode can land without a rewrite.
            </p>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <Fact label="Who" value="Channel owner, this browser" />
              <Fact label="When" value="During a YouTube live, then after it ends" />
              <Fact label="What you keep" value="Marks, caption cues, last 20 sessions" />
              <Fact label="What you export" value="Chapters, .txt, .sbv, .srt" />
            </dl>
          </Section>

          <Section
            id="studio"
            icon={MonitorPlay}
            title="Studio"
            kicker="02"
          >
            <p>
              The left pane is a simulated live. The right pane is the same side
              panel the extension opens. Use the player toolbar to put the demo
              into the state you want:
            </p>
            <ul className="mt-3 space-y-2">
              <Li>
                <strong className="text-foreground">Open live / Leave YouTube</strong>
                {" — "}
                the panel only appears when a YouTube live is detected. Leave
                YouTube to see the idle “No YouTube live” state.
              </Li>
              <Li>
                <strong className="text-foreground">Go live / End live</strong>
                {" — "}
                toggles session status. Caption ingest only runs while the
                session is live, CC is on, and a live is open.
              </Li>
              <Li>
                <strong className="text-foreground">CC on / CC off</strong>
                {" — "}
                stand-in for Live captions on the YouTube player. Marks still
                work with CC off; transcript, SBV, and SRT need cues.
              </Li>
              <Li>
                <strong className="text-foreground">Load sample</strong>
                {" — "}
                drops in a Mega Man X session with four marks (Title card, Intro,
                Spark Mandrill, First game) so you can try export immediately.
              </Li>
              <Li>
                <strong className="text-foreground">Reset session</strong>
                {" — "}
                clears marks, cues, offset, and elapsed time on this machine.
              </Li>
            </ul>
          </Section>

          <Section
            id="marks"
            icon={ListOrdered}
            title="Marks"
            kicker="03"
          >
            <p>
              A mark is a chapter candidate: elapsed time plus a title, saved from
              the hotkey or the Save mark button. Titles stay editable. Delete
              removes the mark from the session. Toggle Chronological / Newest
              first to change list order — export always sorts by time.
            </p>
            <p>
              YouTube only renders description chapters when the block has at
              least three lines. Livemark warns when you are under that. It
              does not invent placeholder chapters. If Auto-prepend Stream start
              is on and your first mark is not already at 0:00, a{" "}
              <code className="font-mono text-[13px] text-paper">0:00 Stream start</code>{" "}
              line is added on export.
            </p>
            <p>
              Default title is the latest caption line when you smash Alt+Shift+S
              without typing. If no cue exists yet it falls back to “Mark”
              (changeable in Options). Max length is 80 characters. Source is
              recorded as hotkey, button, or auto so a later collab mode can tell
              who wrote what.
            </p>
          </Section>

          <Section
            id="captions"
            icon={Captions}
            title="Captions"
            kicker="04"
          >
            <p>
              Live CC on the YouTube player is optional. It is often late, and
              YouTube only offers it on some latency modes. Marks still save
              without it. Voice titles (your microphone) are the better source
              for what you just said while live.
            </p>
            <p>
              The transcript preview shows the most recent 20 cues. Export uses
              the full cue list for the session. In the studio, cues roll in
              while CC is on and the session is live — the same contract as the
              extension, with sample lines instead of a real player.
            </p>
            <p>
              If CC is not seen: reload the YouTube tab once after installing or
              updating Livemark. Use the <strong className="text-foreground">player</strong>{" "}
              Captions / CC button — not live chat, and not Chrome’s own Live
              Caption (that overlay is outside the page, so Livemark cannot read
              it). Auto-captions must print lines on the video. Marks still save
              either way.
            </p>
            <p>
              Alt+Shift+S is also handled on the YouTube page and in the side
              panel. Unpacked Chrome installs often leave the command unbound —
              set it under chrome://extensions/shortcuts, or just focus the live
              tab / panel and press the keys.
            </p>
          </Section>

          <Section
            id="voice"
            icon={Mic}
            title="Voice titles"
            kicker="04b"
          >
            <p>
              YouTube live CC only exists on some latency modes and lags the
              real talk. That delay does not move the timestamp — the mark time
              is always the live player clock at the instant you hit Alt+Shift+S.
              It only mislabels the chapter.
            </p>
            <p>
              Turn on Listen to mic. Livemark listens to your microphone (Chrome’s
              built-in speech recognition — not tab audio, not Whisper). A quick
              mark uses the last ~20 seconds of what you said. Final phrases also
              land in the transcript / SBV so you are not stuck on YouTube CC.
            </p>
            <p>
              Chrome will ask for microphone access once. Allow Livemark. You can
              still type a title to override what it heard.
            </p>
          </Section>

          <Section
            id="offset"
            icon={Clock}
            title="VOD clock"
            kicker="05"
          >
            <p>
              This is the main pitfall. Livemark records time from the live
              player. The file you later watch — and the file YouTube shows
              viewers — uses a different zero. Treat exported SBV, SRT, the
              transcript, and the chapter block as <em>wrong until aligned</em>.
            </p>
            <p>
              Typical causes: YouTube cuts the “waiting for stream” head, the
              live DVR window is not VOD 0:00, you joined the player late, or
              live latency sat several seconds behind the encoder. ±5s is a
              guess. On a three-hour VOD that guess is still wrong at 2:47:00.
            </p>
            <p className="font-medium text-foreground">How to align</p>
            <ol className="mt-2 list-decimal space-y-2 pl-5">
              <li>Wait until the replay has processed. Open that VOD.</li>
              <li>
                Pick one mark you can recognize — a boss, a title card, a line
                you said.
              </li>
              <li>
                Scrub to that exact frame. Type the time on the VOD (
                <span className="font-mono text-[13px] text-paper">12:47</span>{" "}
                or{" "}
                <span className="font-mono text-[13px] text-paper">1:12:47</span>
                ) and press Align. Or, with that frame on screen, press{" "}
                <strong className="text-foreground">Mark is here</strong>.
              </li>
              <li>
                Re-export. Offset is already baked into chapters, .txt, .sbv,
                and .srt. Then ±1s / ±5s are only for a last-frame tweak.
              </li>
            </ol>
            <p>
              Offset = VOD time minus the mark’s live time. Negative offset is
              normal when YouTube trimmed the start. Align once; everything
              else moves with it.
            </p>
          </Section>

          <Section
            id="exports"
            icon={Download}
            title="Exports"
            kicker="06"
          >
            <p>
              Export is local. Nothing is uploaded. Buttons stay disabled until
              the session has at least one mark or one cue.
            </p>
            <div className="mt-4 grid gap-2">
              <ExportRow
                action="Copy chapters"
                output="0:00 Title"
                uses="Marks + optional Stream start"
              />
              <ExportRow
                action="Download .txt"
                output="videoId-YYYYMMDD.txt"
                uses="Caption cues, optional [M:SS]"
              />
              <ExportRow
                action="Download .sbv"
                output="videoId-YYYYMMDD.sbv"
                uses="YouTube native captions"
              />
              <ExportRow
                action="Download .srt"
                output="videoId-YYYYMMDD.srt"
                uses="SubRip, numbered blocks"
              />
            </div>
            <p className="mt-4">
              Paste the chapter block at the top of the VOD description. Upload
              SBV from YouTube Studio → Subtitles, or SRT if you prefer a
              portable format. Align to the VOD first — times in these files are
              live-clock times until you do.
            </p>
          </Section>

          <Section
            id="shortcuts"
            icon={Keyboard}
            title="Shortcuts"
            kicker="07"
          >
            <ul className="space-y-3">
              <li className="flex flex-wrap items-center gap-2">
                <Kbd>Alt</Kbd>
                <span className="text-faint">+</span>
                <Kbd>Shift</Kbd>
                <span className="text-faint">+</span>
                <Kbd>S</Kbd>
                <span className="text-sm text-muted-foreground">
                  Save a mark at the current elapsed time
                </span>
              </li>
              <li className="flex flex-wrap items-center gap-2">
                <Kbd>Alt</Kbd>
                <span className="text-faint">+</span>
                <Kbd>Shift</Kbd>
                <span className="text-faint">+</span>
                <Kbd>E</Kbd>
                <span className="text-sm text-muted-foreground">
                  Open the side panel (studio: focus the mark title)
                </span>
              </li>
            </ul>
            <p className="mt-4">
              Change bindings in{" "}
              <span className="font-mono text-[13px] text-paper">
                chrome://extensions/shortcuts
              </span>
              . The studio listens on this page; the extension registers them as
              Chrome commands so they work on the live tab.
            </p>
          </Section>

          <Section
            id="extension"
            icon={Puzzle}
            title="Chrome extension"
            kicker="08"
          >
            <p>
              Requires Chrome 120+. Load the unpacked build, then pin the icon.
              Download:{" "}
              <a
                href={UNPACKED_ZIP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-paper underline-offset-4 hover:underline"
              >
                livemark-unpacked.zip
              </a>
            </p>
            <ol className="mt-3 list-decimal space-y-2 pl-5">
              <li>
                Download{" "}
                <a
                  href={UNPACKED_ZIP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-paper underline-offset-4 hover:underline"
                >
                  livemark-unpacked.zip
                </a>
                .
              </li>
              <li>
                Open{" "}
                <span className="font-mono text-[13px] text-paper">
                  chrome://extensions
                </span>
                , turn on Developer mode.
              </li>
              <li>Load unpacked and choose the unzipped Livemark folder.</li>
              <li>Pin Livemark. Open a YouTube live.</li>
              <li>
                Turn on Live captions / CC on the player if you want a transcript.
              </li>
              <li>
                Open the side panel from the toolbar icon or{" "}
                <Kbd>Alt</Kbd>
                <span className="mx-1 text-faint">+</span>
                <Kbd>Shift</Kbd>
                <span className="mx-1 text-faint">+</span>
                <Kbd>E</Kbd>
                .
              </li>
            </ol>
            <p className="mt-4">
              The panel stays empty until a YouTube live is the active tab. Marks
              and cues are stored locally, keyed to the video. Ending the live
              keeps the session so you can export after the fact.
            </p>
          </Section>

          <Section
            id="options"
            icon={SlidersHorizontal}
            title="Options"
            kicker="09"
          >
            <p>
              In Chrome: Extensions → Livemark → Details → Extension options.
              In the studio, the two export checkboxes live on the panel itself.
            </p>
            <ul className="mt-3 space-y-2">
              <Li>
                <strong className="text-foreground">Default mark title</strong> —
                used when you save without typing a title.
              </Li>
              <Li>
                <strong className="text-foreground">Auto-prepend Stream start</strong> —
                adds a 0:00 line on chapter copy if the first mark is not already
                at zero.
              </Li>
              <Li>
                <strong className="text-foreground">Caption timestamps in transcript</strong> —
                prefixes each .txt line with [M:SS].
              </Li>
              <Li>
                <strong className="text-foreground">Default offset</strong> —
                starting correction in seconds for new sessions.
              </Li>
            </ul>
            <p>
              YouTube account connect and invite mods are placeholders. They are
              disabled on purpose for v1.
            </p>
          </Section>

          <Section
            id="limits"
            icon={TriangleAlert}
            title="Limits"
            kicker="10"
          >
            <ul className="space-y-2">
              <Li>
                Live player time is not VOD time. Align one mark to the replay
                before you trust SBV, SRT, or chapters.
              </Li>
              <Li>Live CC is optional. Voice titles use your mic instead of delayed YouTube captions.</Li>
              <Li>Marks still work with CC off and with the mic off.</Li>
              <Li>No tab audio capture, Whisper, or YouTube Data API. Mic speech uses Chrome’s built-in recognizer.</Li>
              <Li>Last 20 sessions kept locally (FIFO). Older ones drop off.</Li>
              <Li>
                Only public player state and caption DOM are read. Signed YouTube
                internals are out of scope.
              </Li>
              <Li>
                Owner mode only. Collaborator access is reserved, not shipped.
              </Li>
            </ul>
          </Section>
        </article>
      </div>
    </div>
  );
}

function Section({
  id,
  icon: Icon,
  title,
  kicker,
  children,
}: {
  id: string;
  icon: typeof Radio;
  title: string;
  kicker: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-28 border-t border-border py-10 first:border-t-0"
    >
      <p className="font-mono text-[11px] text-faint">{kicker}</p>
      <h2 className="mt-1 flex items-center gap-2 text-xl font-semibold tracking-tight">
        <Icon className="size-5 text-muted-foreground" aria-hidden />
        {title}
      </h2>
      <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-muted-foreground">
        {children}
      </div>
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-3">
      <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
        {label}
      </dt>
      <dd className="mt-1 text-sm text-foreground">{value}</dd>
    </div>
  );
}

function ExportRow({
  action,
  output,
  uses,
}: {
  action: string;
  output: string;
  uses: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2.5">
      <p className="text-sm font-medium text-foreground">{action}</p>
      <p className="mt-0.5 font-mono text-xs text-paper break-all">{output}</p>
      <p className="mt-1 text-sm text-muted-foreground">{uses}</p>
    </div>
  );
}

function Li({ children }: { children: ReactNode }) {
  return <li className="pl-0 text-[15px] leading-relaxed">{children}</li>;
}
