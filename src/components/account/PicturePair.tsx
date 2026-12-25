import type { CSSProperties, ReactNode } from "react";
import { kitChipClass, kitChipOnClass } from "@/components/ScreenKit";
import type { Theme } from "@/lib/theme";

/**
 * Two choices side by side, each a small picture of what it gives over its name, as
 * account-appearance-v3.html draws Theme and View. The whole tile is the button. The picture is hidden
 * from a screen reader: the name says the choice.
 */
export function PicturePair<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  /** null presses neither, for a choice not read yet (the saved theme before mount). */
  value: T | null;
  onChange: (value: T) => void;
  options: { value: T; label: string; picture: ReactNode }[];
}) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-2 gap-[12px]">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.value)}
            className={`grid min-h-11 min-w-0 gap-[8px] rounded-card p-[8px] text-center text-sub ${on ? `${kitChipOnClass} !border-blue` : kitChipClass}`}
          >
            <span aria-hidden className="block">{option.picture}</span>
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The colours a theme picture is drawn in, so Light always looks light and Dark always looks dark,
 * whichever theme the page is in. They are lyra-tokens.css's own values: change them there and here together.
 */
export const THEME_SAMPLE: Record<Theme, Record<string, string>> = {
  light: {
    "--lyra-ground-rgb": "244 247 250",
    "--lyra-panel-rgb": "255 255 255",
    "--lyra-line-rgb": "226 232 240",
    "--lyra-line-strong-rgb": "205 215 227",
    "--lyra-ink-rgb": "18 34 42",
    "--lyra-ink-3-rgb": "79 94 102",
  },
  dark: {
    "--lyra-ground-rgb": "7 9 12",
    "--lyra-panel-rgb": "13 20 28",
    "--lyra-line-rgb": "27 37 48",
    "--lyra-line-strong-rgb": "38 50 65",
    "--lyra-ink-rgb": "238 243 248",
    "--lyra-ink-3-rgb": "147 161 176",
  },
};

const SCREEN = "grid h-[92px] content-start gap-[4px] overflow-hidden rounded-control border border-line-strong bg-ground p-[6px]";
const CARD = "block rounded-[4px] border border-line bg-panel";
const TITLE = "block rounded-full bg-ink";
const WORDS = "block h-[4px] rounded-full bg-ink-3";

export function ThemePicture({ theme }: { theme: Theme }) {
  return (
    <span data-theme-picture={theme} style={THEME_SAMPLE[theme] as CSSProperties} className={SCREEN}>
      <span className={`${CARD} h-[12px]`} />
      <span className={`${TITLE} h-[6px] w-[45%]`} />
      <span className={`${CARD} !grid h-[30px] content-center gap-[4px] px-[6px]`}>
        <span className={`${WORDS} w-[70%]`} />
        <span className={`${WORDS} w-[40%]`} />
      </span>
      <span className={`${CARD} h-[12px]`} />
    </span>
  );
}

/** Simple is one calm card; Full is a dense grid over rows. */
export function ViewPicture({ view }: { view: "simple" | "full" }) {
  if (view === "simple") {
    return (
      <span className={SCREEN}>
        <span className={`${TITLE} h-[8px] w-[40%]`} />
        <span className={`${CARD} h-[34px]`} />
        <span className={`${CARD} h-[14px]`} />
      </span>
    );
  }
  return (
    <span className={SCREEN}>
      <span className={`${TITLE} h-[5px] w-[30%]`} />
      <span className="grid grid-cols-3 gap-[3px]">
        {[0, 1, 2, 3, 4, 5].map((place) => (
          <span key={place} className={`${CARD} h-[14px]`} />
        ))}
      </span>
      {[0, 1, 2].map((place) => (
        <span key={place} className={`${CARD} h-[8px]`} />
      ))}
    </span>
  );
}
