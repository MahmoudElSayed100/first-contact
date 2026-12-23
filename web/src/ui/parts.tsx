import { glyphOf, spoken } from "../glyphs";
import { SEEN, type Deal } from "../game";
import { deal, type Random } from "../game";
import type { Message } from "../net";

/** Whole percent. Only a perfect record is called 100%. */
export const percent = (x: number) => `${x < 1 ? Math.min(99, Math.round(x * 100)) : 100}%`;
export const randomDeal = (random: Random = Math.random): Deal => deal(random, SEEN);
export const pickOne = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;

export function GlyphIcon({ token }: { token: number }) {
  const glyph = glyphOf(token);
  return (
    <svg class="glyph" viewBox="0 0 32 32" aria-hidden="true">
      <path d={glyph.path} />
      {glyph.dot && <circle cx={glyph.dot[0]} cy={glyph.dot[1]} r="2.6" />}
    </svg>
  );
}

export function Words({ message, slots = false, small = false }: { message: Message; slots?: boolean; small?: boolean }) {
  const shown = slots ? message : message.filter((t) => t > 0);
  return (
    <span class={`words${small ? " small" : ""}`} role="img" aria-label={spoken(message)}>
      {shown.length ? (
        shown.map((t, i) => (
          <span key={i} class={t ? "word" : "word empty"}>
            {t > 0 && <GlyphIcon token={t} />}
          </span>
        ))
      ) : (
        <span class="silence">silence</span>
      )}
    </span>
  );
}

export function Choice<T extends string>(props: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div class="choice" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === props.value} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
