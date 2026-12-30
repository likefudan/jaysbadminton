import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { api, keepAnswer, keptAnswer, savesSoFar } from "./api";
import { t } from "./lang";

/**
 * A page shows once everything on it is in (Ke Li 2026-12-09, and again 2026-12-30: 「一闪，然后就增加了一个东西」):
 * a part that comes in later pushes the ones below it down, under the finger. But never longer than this for
 * one slow answer: what is in is shown then, and the late part comes in when it comes.
 */
const LONGEST_MS = 1500;

/** True once `ready` was, or after LONGEST_MS; then it stays so, whatever is asked for again. */
export function useShown(ready: boolean): boolean {
  const shown = useRef(false);
  const [late, setLate] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setLate(true), LONGEST_MS);
    return () => clearTimeout(id);
  }, []);
  if (ready || late) shown.current = true;
  return shown.current;
}

/** What couldn't be answered last time: a page opened again doesn't wait for it once more. */
const refused = new Set<string>();

/** Whether each of `paths` was answered, well or not. What the parts ask for themselves is asked once (api.ts). */
function useAnswered(paths: string[]): boolean {
  const all = paths.join(" ");
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const since = savesSoFar();
    const ask = (path: string) =>
      api(path).then(
        (data) => {
          refused.delete(path);
          keepAnswer(path, data, since);
        },
        () => refused.add(path),
      );
    void Promise.all(all ? all.split(" ").map(ask) : []).then(() => alive && setDone(all));
    return () => {
      alive = false;
    };
  }, [all]);
  return done === all || paths.every((p) => refused.has(p) || keptAnswer(p) !== undefined);
}

/**
 * Holds its children back until what they ask for (`paths`) has been answered, so that they appear at once.
 * They are there from the start, out of sight, so nothing is asked later than it was. `known`: whatever else
 * has to be known first.
 */
export function Together(props: { paths: string[]; known?: boolean; children: ComponentChildren }) {
  const answered = useAnswered(props.paths);
  const shown = useShown(answered && props.known !== false);
  return (
    <>
      {!shown && (
        <p class="muted together-wait" role="status">
          {t("加载中…")}
        </p>
      )}
      <div class={shown ? "together" : "together held"}>{props.children}</div>
    </>
  );
}
