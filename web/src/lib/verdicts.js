import { CircleX, TriangleAlert, CircleCheck, CircleHelp, Languages, Globe2, ScanText, AudioLines, Scale, PenLine, Waypoints, FileSearch } from "lucide-react";

export const VERDICTS = {
  FALSE: { label: "False", color: "var(--v-false)", icon: CircleX, orb: "#e0352b" },
  MISLEADING: { label: "Misleading", color: "var(--v-misleading)", icon: TriangleAlert, orb: "#ef8f00" },
  TRUE: { label: "True", color: "var(--v-true)", icon: CircleCheck, orb: "#14945f" },
  UNVERIFIED: { label: "Not confirmed", color: "var(--v-unverified)", icon: CircleHelp, orb: "#8a8190" },
};
export const verdictMeta = (v) => VERDICTS[v] || VERDICTS.UNVERIFIED;

export const STEPS = {
  read: { label: "Reading your file", icon: FileSearch },
  listen: { label: "Listening to the audio", icon: AudioLines },
  detect: { label: "Detecting the language", icon: ScanText },
  translate: { label: "Translating to English", icon: Languages },
  dataset: { label: "Comparing both ways", icon: Waypoints },
  web: { label: "Checking trusted sources", icon: Globe2 },
  verdict: { label: "Weighing the evidence", icon: Scale },
  render: { label: "Writing your answer", icon: PenLine },
};

const CORE = ["detect", "translate", "dataset", "web", "verdict", "render"];
export const PIPELINES = {
  text: CORE,
  image: ["read", ...CORE],
  audio: ["read", "listen", ...CORE],
  video: ["read", "listen", ...CORE],
};
