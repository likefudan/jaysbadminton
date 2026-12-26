import { useEffect, useRef, useState } from "preact/hooks";
import { scannedGroup } from "../../shared/groupLink";
import { scannedInvite } from "../../shared/invite";
import { t } from "../lang";

interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type DetectorClass = new (options: { formats: string[] }) => Detector;

/** Reads the QR code in a frame: the browser's own reader where it has one, jsQR (loaded then) elsewhere. */
async function reader(): Promise<(video: HTMLVideoElement) => Promise<string | null>> {
  const Native = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (Native) {
    const detector = new Native({ formats: ["qr_code"] });
    return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
  }
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  return async (video) => {
    // Half a megapixel is plenty for a code held up to the camera, and quick on an old phone.
    const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" })?.data ?? null;
  };
}

/**
 * 加群 by a group's QR code, in the page (Ke Li 2026-12-24): the phone's own camera app would open the
 * group in the browser, outside the web app on the home screen. The picture never leaves the phone.
 */
export function ScanGroup(props: { onClose: () => void; onInvite: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string>();
  useEffect(() => {
    let over = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      } catch {
        return setProblem(t("用不了相机。请在浏览器的设置里允许使用相机，或者直接填邀请码。"));
      }
      const el = video.current;
      if (over || !el) return stream.getTracks().forEach((track) => track.stop());
      el.srcObject = stream;
      await el.play().catch(() => {});
      const read = await reader().catch(() => null);
      if (!read) return setProblem(t("这个浏览器不能扫码，请直接填邀请码。"));
      const look = async () => {
        if (over) return;
        const text = el.videoWidth ? await read(el).catch(() => null) : null;
        if (over) return;
        if (text) {
          // An invitation: the code goes into the form, as if typed.
          const code = scannedInvite(text, location.origin);
          if (code) return props.onInvite(code);
          const to = scannedGroup(text, location.origin);
          // A full load: the group's pages are another part of the website (base.ts).
          if (to) return location.assign(to);
          setProblem(t("这不是这里的二维码。请扫群友分享的邀请二维码、活动二维码。"));
        }
        timer = setTimeout(look, 250);
      };
      look();
    })();
    return () => {
      over = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);
  return (
    <div class="card rl-scan">
      {/* muted + playsinline: iOS plays it in the page, without asking. */}
      <video ref={video} muted playsInline aria-label={t("相机画面")} />
      <p class={problem ? "bad" : undefined} role={problem ? "alert" : undefined}>
        {problem ?? t("对准邀请二维码或活动的二维码。")}
      </p>
      <button type="button" class="button secondary block" onClick={props.onClose}>
        {t("不扫了")}
      </button>
    </div>
  );
}
