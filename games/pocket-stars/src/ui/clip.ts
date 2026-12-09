/**
 * A video of the table: the canvas recorded while a highlight plays, to keep or send. Uses the
 * browser's own recorder (MP4 where it can make one, as on iPhones; WebM otherwise), so it costs
 * nothing to load and is simply missing where the browser can't record a canvas.
 */

const TYPES = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];

/** The best kind of video this browser can record, or null if it can't. */
export function clipType(): string | null {
  if (typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement.prototype.captureStream !== "function") return null;
  return TYPES.find(t => MediaRecorder.isTypeSupported(t)) ?? null;
}

export interface Clip {
  /** Stop and get the video (null if nothing was recorded). */
  stop(): Promise<Blob | null>;
  /** Stop and throw it away. */
  cancel(): void;
}

/** Start recording the canvas, or null where the browser can't. */
export function recordClip(canvas: HTMLCanvasElement, fps = 30): Clip | null {
  const type = clipType();
  if (!type) return null;
  let rec: MediaRecorder;
  let stream: MediaStream;
  try {
    stream = canvas.captureStream(fps);
    rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 });
  } catch {
    return null;
  }
  const parts: Blob[] = [];
  const plain = type.split(";")[0];
  rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
  rec.start(250);
  const end = () => stream.getTracks().forEach(t => t.stop());
  return {
    stop: () => new Promise(resolve => {
      if (rec.state === "inactive") { end(); resolve(parts.length ? new Blob(parts, { type: plain }) : null); return; }
      rec.onstop = () => { end(); resolve(parts.length ? new Blob(parts, { type: plain }) : null); };
      rec.stop();
    }),
    cancel: () => { rec.onstop = end; if (rec.state !== "inactive") rec.stop(); else end(); },
  };
}

/** A file name for a clip: "pocket-stars-bank-shot.mp4". */
export function clipName(text: string, blob: Blob): string {
  const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "shot";
  return `pocket-stars-${slug}.${blob.type.includes("mp4") ? "mp4" : "webm"}`;
}

/** Send the clip with the phone's share sheet where there is one, otherwise download it. */
export async function saveClip(blob: Blob, name: string): Promise<"shared" | "saved"> {
  const file = new File([blob], name, { type: blob.type });
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Pocket Stars" });
      return "shared";
    } catch (e) {
      // (closing the share sheet isn't a failure; anything else falls back to a download)
      if ((e as DOMException)?.name === "AbortError") return "shared";
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "saved";
}
