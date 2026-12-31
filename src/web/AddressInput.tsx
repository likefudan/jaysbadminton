import type { AddressResolved, AddressSuggestions } from "../shared/types";
import { useEffect, useRef, useState } from "preact/hooks";
import type { AddressSuggestion } from "../shared/types";
import { api } from "./api";
import { t } from "./i18n";

const newSession = () =>
  typeof crypto.randomUUID === "function" ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now();

/**
 * A text field with place suggestions as you type, Northern California first. Lookups go through
 * our server (Google Places when configured, otherwise Photon). The venue's name and its address
 * are both this one field, so they look and behave the same.
 */
function PlaceInput(props: {
  base: string; // /api/admin/<token>
  label: string;
  placeholder: string;
  autocomplete?: string;
  value: string;
  onInput: (v: string) => void;
  /** Which suggestions this field offers (the name field: only places that have a name). */
  keep?: (s: AddressSuggestion) => boolean;
  /** A suggestion was tapped. `address` is its full street address, once looked up. */
  onPick: (s: AddressSuggestion, address: string | null) => void;
}) {
  const [list, setList] = useState<AddressSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const typed = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  // One Google billing session per address picked: keystrokes plus the final lookup.
  const session = useRef(newSession());
  const cache = useRef(new Map<string, AddressSuggestion[]>());

  useEffect(() => {
    const q = props.value.trim();
    if (!typed.current || q.length < 3) {
      setList([]);
      setSearching(false);
      return;
    }
    const hit = cache.current.get(q.toLowerCase());
    if (hit) {
      setList(hit);
      setOpen(hit.length > 0);
      return;
    }
    let live = true;
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await api<AddressSuggestions>(`${props.base}/places?q=${encodeURIComponent(q)}&s=${session.current}`);
        const found = props.keep ? r.suggestions.filter(props.keep) : r.suggestions;
        cache.current.set(q.toLowerCase(), found);
        if (!live) return;
        setList(found);
        setOpen(found.length > 0);
      } catch {
        // Offline or the lookup failed: the field still works as plain text.
      } finally {
        if (live) setSearching(false);
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [props.value]);

  async function pick(s: AddressSuggestion) {
    typed.current = false;
    setOpen(false);
    props.onPick(s, null);
    if (s.id) {
      const r = await api<AddressResolved>(
        `${props.base}/places/${encodeURIComponent(s.id)}?s=${session.current}`,
      ).catch(() => null);
      if (r?.address) props.onPick(s, r.address);
    }
    session.current = newSession();
  }

  return (
    <label class="field suggest">
      <span>
        {props.label}
        {searching && <em class="searching">{t("搜索中…")}</em>}
      </span>
      <span class="clearable">
        <input
          ref={input}
          value={props.value}
          placeholder={props.placeholder}
          autocomplete={props.autocomplete ?? "off"}
          onInput={(e) => {
            typed.current = true;
            props.onInput((e.target as HTMLInputElement).value);
          }}
          onFocus={() => setOpen(list.length > 0)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
        {/* A wrong venue or address goes in one tap (Ke Li 2026-12-25), not by holding backspace. */}
        {props.value && (
          <button
            type="button"
            class="field-clear"
            aria-label={t("清空{field}", { field: props.label })}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.preventDefault();
              typed.current = false;
              setOpen(false);
              props.onInput("");
              input.current?.focus();
            }}
          >
            ✕
          </button>
        )}
      </span>
      {open && (
        <ul class="suggestions">
          {list.map((s) => (
            <li key={s.id ?? s.label}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)}>
                {s.place && <strong>{s.place}</strong>}
                <span>{s.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </label>
  );
}

/**
 * US address field. Picking a business also offers its name, so a new venue can be filled from
 * one search.
 */
export function AddressInput(props: {
  base: string;
  value: string;
  onInput: (v: string) => void;
  onPlace?: (name: string) => void;
}) {
  return (
    <PlaceInput
      base={props.base}
      label={t("地址")}
      placeholder={t("输入地址或球馆名，会自动联想")}
      autocomplete="street-address"
      value={props.value}
      onInput={props.onInput}
      onPick={(s, address) => {
        if (address === null && s.place) props.onPlace?.(s.place);
        props.onInput(address ?? s.label);
      }}
    />
  );
}

/** The venue's name, with the same suggestions: picking a place fills its name and its address. */
export function VenueInput(props: {
  base: string;
  value: string;
  onInput: (v: string) => void;
  onAddress: (address: string) => void;
}) {
  return (
    <PlaceInput
      base={props.base}
      label={t("场馆")}
      placeholder={t("输入球馆名，会自动联想")}
      value={props.value}
      onInput={props.onInput}
      keep={(s) => !!s.place}
      onPick={(s, address) => {
        if (address === null) props.onInput(s.place);
        props.onAddress(address ?? s.label);
      }}
    />
  );
}
