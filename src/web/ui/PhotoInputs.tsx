import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { t } from "../i18n";
import { shrinkPhoto } from "../photo";

/**
 * 拍照: the camera, or 相册 for a photo already taken. Two inputs: Android's Chrome shows only the photo
 * picker (no camera) for a plain image/* input, so the main button asks for the camera with capture.
 */
export function PhotoInputs(props: { busy: boolean; label: ComponentChildren; onPick: (file: File) => void }) {
  function pick(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ""; // the same photo can be picked again after a failure
    if (file) props.onPick(file);
  }
  const off = props.busy ? " disabled" : "";
  return (
    <div class="cq-photo-row">
      <label class={`button secondary cq-photo-button cq-photo-camera${off}`}>
        <input type="file" accept="image/*" capture="environment" disabled={props.busy} onChange={pick} />
        {props.label}
      </label>
      <label class={`button secondary cq-photo-button cq-photo-album${off}`}>
        <input type="file" accept="image/*" disabled={props.busy} onChange={pick} />
        {t("相册")}
      </label>
    </div>
  );
}

/** The photo as the model gets it, or an error that says to take another. */
export async function readable(file: File): Promise<string> {
  try {
    return await shrinkPhoto(file);
  } catch {
    throw new Error(t("这张照片打不开，请重新拍一张"));
  }
}

/** The photo to check against; a tap shows all of it. */
export function PhotoView(props: { url: string; alt: string }) {
  const [big, setBig] = useState(false);
  return (
    <button type="button" class={big ? "cq-photo-view big" : "cq-photo-view"} onClick={() => setBig(!big)}>
      <img src={props.url} alt={props.alt} />
    </button>
  );
}
