"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useT } from "@/lib/i18n";
import { ArrowUp, AudioLines, Clapperboard, FileAudio, FileVideo, ImageIcon, Loader2, Mic, Square, Type, Upload, X } from "lucide-react";

const TABS = [
  { id: "text", label: "Text", icon: Type },
  { id: "image", label: "Screenshot", icon: ImageIcon },
  { id: "audio", label: "Voice / audio", icon: AudioLines },
  { id: "video", label: "Video", icon: Clapperboard },
];
const ACCEPT = {
  image: "image/png,image/jpeg,image/webp,image/gif",
  audio: "audio/*,.ogg,.opus,.m4a,.mp3,.wav,.webm",
  video: "video/mp4,video/webm,video/quicktime",
};
const LIMIT_MB = { image: 10, audio: 50, video: 150 };

function kindOf(file) {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/") || /\.(ogg|opus|m4a|mp3|wav)$/i.test(file.name)) return "audio";
  return null;
}

export default function Composer({ busy, onSubmit, onStop, samples, levelRef, onRecording }) {
  const t = useT();
  const [tab, setTab] = useState("text");
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [rec, setRec] = useState(null); // {start, recorder, stream, ctx}
  const [elapsed, setElapsed] = useState(0);
  const [bars, setBars] = useState(Array(28).fill(0.08));
  const inputRef = useRef(null);
  const taRef = useRef(null);

  // Paste a screenshot anywhere on the page
  useEffect(() => {
    const onPaste = (e) => {
      const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
      if (item) {
        e.preventDefault();
        acceptFile(item.getAsFile());
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  // Drag files over the whole window
  useEffect(() => {
    let depth = 0;
    const enter = (e) => {
      if ([...(e.dataTransfer?.types || [])].includes("Files")) {
        depth++;
        setDragging(true);
      }
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const over = (e) => e.preventDefault();
    const drop = (e) => {
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const f = e.dataTransfer?.files?.[0];
      if (f) acceptFile(f);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  });

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  function acceptFile(f) {
    setError("");
    const k = kindOf(f);
    if (!k) return setError(t("That file type isn't supported. Try a screenshot, an audio file or a video."));
    if (f.size > LIMIT_MB[k] * 1e6) return setError(t("That file is too large. The limit is {n} MB.", { n: LIMIT_MB[k] }));
    setTab(k);
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  function clearFile() {
    setFile(null);
    setPreview(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function startRec() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      src.connect(an);
      const data = new Uint8Array(an.frequencyBinCount);
      const chunks = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        const type = recorder.mimeType || "audio/webm";
        const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        const f = new File(chunks, `voice-note.${ext}`, { type });
        stream.getTracks().forEach((t) => t.stop());
        ctx.close();
        if (levelRef) levelRef.current = 0;
        onRecording?.(false);
        acceptFile(f);
      };
      recorder.start(250);
      const start = Date.now();
      const loop = () => {
        if (recorder.state !== "recording") return;
        an.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length / 255;
        if (levelRef) levelRef.current = Math.min(1, avg * 2.2);
        setBars((b) => [...b.slice(1), Math.max(0.08, Math.min(1, avg * 2.6))]);
        setElapsed((Date.now() - start) / 1000);
        if ((Date.now() - start) / 1000 > 600) recorder.stop();
        requestAnimationFrame(loop);
      };
      setRec({ recorder });
      onRecording?.(true);
      loop();
    } catch {
      setError(t("Microphone access was blocked. Allow it in your browser, or upload an audio file instead."));
    }
  }

  function stopRec() {
    rec?.recorder?.state === "recording" && rec.recorder.stop();
    setRec(null);
    setElapsed(0);
    setBars(Array(28).fill(0.08));
  }

  const canSubmit = !busy && (tab === "text" ? text.trim().length > 2 : !!file);

  function submit() {
    if (!canSubmit) return;
    if (tab === "text") onSubmit({ type: "text", text: text.trim() });
    else onSubmit({ type: tab, file, url: preview });
  }

  const mm = `${Math.floor(elapsed / 60)}:${String(Math.floor(elapsed % 60)).padStart(2, "0")}`;

  return (
    <div className="relative w-full">
      <div className="glass-strong relative overflow-hidden rounded-[30px] p-2.5 sm:p-3">
        {/* tabs */}
        <div className="no-scrollbar flex gap-1 overflow-x-auto p-0.5" role="tablist" aria-label={t("What do you want to check?")}>
          {TABS.map((tb) => {
            const Icon = tb.icon;
            const active = tab === tb.id;
            return (
              <button
                key={tb.id}
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(tb.id);
                  setError("");
                  if (file && kindOf(file) !== tb.id) clearFile();
                }}
                className={`relative flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${
                  active ? "text-white" : "text-ink-2 hover:text-ink"
                }`}
              >
                {active && (
                  <motion.span layoutId="tab-pill" className="btn-accent absolute inset-0 rounded-full" transition={{ type: "spring", stiffness: 420, damping: 34 }} />
                )}
                <Icon size={16} className="relative" />
                <span className="relative">{t(tb.label)}</span>
              </button>
            );
          })}
        </div>

        {/* body */}
        <div className="px-2 pb-1 pt-2 sm:px-3">
          <AnimatePresence mode="wait" initial={false}>
            {tab === "text" ? (
              <motion.div key="text" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                <textarea
                  ref={taRef}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    e.target.style.height = "auto";
                    e.target.style.height = Math.min(e.target.scrollHeight, 320) + "px";
                  }}
                  onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === "Enter" && submit()}
                  rows={3}
                  dir="auto"
                  placeholder={t("Paste the forwarded message here, in any language…")}
                  aria-label={t("Message to check")}
                  className="min-h-[110px] w-full resize-none bg-transparent px-1 py-2 text-[1.05rem] leading-relaxed text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none"
                />
              </motion.div>
            ) : (
              <motion.div key={tab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="min-h-[110px] py-2">
                {file ? (
                  <FileChip file={file} preview={preview} kind={tab} onClear={clearFile} t={t} />
                ) : rec ? (
                  <div className="flex min-h-[96px] items-center gap-4 rounded-2xl border border-accent/30 bg-accent-soft px-4">
                    <span className="relative flex h-3 w-3">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
                      <span className="relative inline-flex h-3 w-3 rounded-full bg-accent" />
                    </span>
                    <span className="font-mono text-sm font-semibold tabular-nums text-ink">{mm}</span>
                    <div className="flex h-12 flex-1 items-center gap-[3px]" aria-hidden>
                      {bars.map((b, i) => (
                        <span key={i} className="w-full rounded-full bg-accent transition-[height] duration-75" style={{ height: `${b * 100}%`, opacity: 0.35 + b * 0.65 }} />
                      ))}
                    </div>
                    <button onClick={stopRec} className="btn-accent flex h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold">
                      <Square size={14} fill="currentColor" /> {t("Stop")}
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => inputRef.current?.click()}
                    className="group flex min-h-[96px] w-full items-center justify-center gap-4 rounded-2xl border-[1.5px] border-dashed border-line px-4 text-start transition hover:border-accent/50 hover:bg-accent-soft"
                  >
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent transition group-hover:scale-105">
                      <Upload size={20} />
                    </span>
                    <span>
                      <span className="block font-semibold text-ink">
                        {tab === "image" ? t("Drop or paste a screenshot") : tab === "audio" ? t("Drop a voice note or audio clip") : t("Drop a video clip")}
                      </span>
                      <span className="text-sm text-ink-3">
                        {tab === "image" && t("PNG, JPG or WebP · up to 10 MB · or press ⌘/Ctrl+V anywhere")}
                        {tab === "audio" && t("WhatsApp voice notes, mp3, m4a, wav · up to 10 min")}
                        {tab === "video" && t("mp4 or webm · up to 3 min · we listen and read on-screen text")}
                      </span>
                    </span>
                  </button>
                )}
                <input ref={inputRef} type="file" accept={ACCEPT[tab]} className="hidden" onChange={(e) => e.target.files?.[0] && acceptFile(e.target.files[0])} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* footer */}
        <div className="flex items-center gap-2 px-1.5 pb-0.5 pt-1">
          <button
            onClick={() => inputRef.current?.click() || (tab === "text" && setTab("image"))}
            className="grid h-11 w-11 place-items-center rounded-full border border-line text-ink-2 transition hover:border-accent/40 hover:text-ink"
            aria-label={t("Attach a file")}
            title={t("Attach a screenshot, audio or video")}
          >
            <span className="text-xl leading-none">+</span>
          </button>
          <span className="hidden text-xs text-ink-3 sm:inline">{tab === "text" ? t("⌘/Ctrl + Enter to check") : ""}</span>
          <div className="ms-auto flex items-center gap-2">
            {(tab === "audio" || tab === "text") && !file && (
              <button
                onClick={rec ? stopRec : () => (setTab("audio"), startRec())}
                className={`grid h-11 w-11 place-items-center rounded-full transition ${rec ? "btn-accent" : "border border-line text-ink-2 hover:text-ink"}`}
                aria-label={rec ? t("Stop recording") : t("Record a voice note")}
                title={t("Record your voice")}
              >
                <Mic size={18} />
              </button>
            )}
            {busy ? (
              <button onClick={onStop} className="flex h-12 items-center gap-2 rounded-full border border-line px-4 text-sm font-semibold text-ink-2" aria-label={t("Stop checking")}>
                <Loader2 size={16} className="animate-spin text-accent" /> {t("Checking…")}
              </button>
            ) : (
              <motion.button
                whileTap={{ scale: 0.92 }}
                onClick={submit}
                disabled={!canSubmit}
                className="btn-accent flex h-12 items-center gap-2 rounded-full pe-2 ps-5 text-[0.95rem] font-semibold disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
              >
                {t("Check it")}
                <span className="grid h-8 w-8 place-items-center rounded-full bg-white/20">
                  <ArrowUp size={17} />
                </span>
              </motion.button>
            )}
          </div>
        </div>

        {/* full-window drag overlay */}
        <AnimatePresence>
          {dragging && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="pointer-events-none fixed inset-0 z-[60] grid place-items-center bg-[color-mix(in_srgb,var(--bg)_70%,transparent)] backdrop-blur-sm"
            >
              <div className="rounded-[32px] border-2 border-dashed border-accent px-10 py-8 text-center">
                <Upload className="mx-auto mb-2 text-accent" />
                <p className="font-display text-2xl font-semibold">{t("Drop it to check")}</p>
                <p className="text-sm text-ink-3">{t("Screenshot, voice note, audio or video")}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {error && (
          <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="alert" className="mt-3 text-center text-sm font-medium text-[var(--v-false)]">
            {error}
          </motion.p>
        )}
      </AnimatePresence>

      {samples?.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <span className="text-xs font-semibold uppercase eyebrow text-ink-3">{t("Try")}</span>
          {samples.map((s) => (
            <button
              key={s.text}
              onClick={() => {
                setTab("text");
                clearFile();
                setText(s.text);
                onSubmit({ type: "text", text: s.text });
              }}
              disabled={busy}
              dir="auto"
              className="glass max-w-[17rem] truncate rounded-full px-3.5 py-2 text-[0.82rem] font-medium text-ink-2 transition hover:-translate-y-0.5 hover:text-ink disabled:opacity-50"
              title={s.text}
            >
              {s.text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function FileChip({ file, preview, kind, onClear, t }) {
  const Icon = kind === "audio" ? FileAudio : FileVideo;
  return (
    <div className="flex min-h-[96px] items-center gap-4 rounded-2xl border border-line bg-[var(--glass)] p-3">
      {kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt={t("Your screenshot")} className="h-20 w-20 rounded-xl object-cover" />
      ) : kind === "video" ? (
        <video src={preview} className="h-20 w-28 rounded-xl object-cover" muted />
      ) : (
        <span className="grid h-16 w-16 place-items-center rounded-xl bg-accent-soft text-accent">
          <Icon size={24} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-ink">{file.name}</p>
        <p className="text-sm text-ink-3">{(file.size / 1e6).toFixed(1)} MB · {t("ready to check")}</p>
        {kind === "audio" && <audio src={preview} controls className="mt-2 h-8 w-full max-w-xs" />}
      </div>
      <button onClick={onClear} className="grid h-10 w-10 place-items-center rounded-full text-ink-3 hover:bg-[var(--glass)] hover:text-ink" aria-label={t("Remove file")}>
        <X size={18} />
      </button>
    </div>
  );
}
