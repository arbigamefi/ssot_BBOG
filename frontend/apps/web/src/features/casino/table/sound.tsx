"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { SpeakerWaveIcon, SpeakerXMarkIcon } from "@heroicons/react/24/outline";

import { ROOM_CONTROL } from "./styles";
import type { TableSound } from "./table-sound";

const SOUND_KEY = "agf-table-sound";

type Sound = {
  engine: React.RefObject<TableSound | null>;
  on: boolean;
  toggle: () => void;
};

const SILENT: Sound = { engine: { current: null }, on: false, toggle: () => {} };
const SoundContext = React.createContext<Sound>(SILENT);

/** The room's sound: the table plays it, the room's bar switches it. */
export const useSound = () => React.useContext(SoundContext);

/**
 * Holds a room's sound: off until the player turns it on, remembered on this device. The
 * synthesiser is loaded only once sound is on.
 */
export function SoundProvider({ children }: { children: React.ReactNode }) {
  const engine = React.useRef<TableSound | null>(null);
  const [on, setOn] = React.useState(false);

  React.useEffect(() => {
    try {
      if (window.localStorage.getItem(SOUND_KEY) === "on") setOn(true);
    } catch {
      // Storage may be blocked; sound stays off.
    }
  }, []);

  React.useEffect(() => {
    if (!on) return;
    let cancelled = false;
    void import("./table-sound").then(({ createTableSound }) => {
      if (!cancelled) engine.current = createTableSound();
    });
    return () => {
      cancelled = true;
      engine.current?.close();
      engine.current = null;
    };
  }, [on]);

  const toggle = React.useCallback(() => {
    setOn((current) => {
      try {
        window.localStorage.setItem(SOUND_KEY, current ? "off" : "on");
      } catch {
        // The choice lasts for this visit only.
      }
      return !current;
    });
  }, []);

  const sound = React.useMemo(() => ({ engine, on, toggle }), [on, toggle]);
  return <SoundContext.Provider value={sound}>{children}</SoundContext.Provider>;
}

/** The sound switch, in the room's bar; on a phone only its icon shows. */
export function SoundButton() {
  const t = useTranslations("casino.table.sound");
  const { on, toggle } = useSound();
  const label = on ? t("on") : t("off");
  const Icon = on ? SpeakerWaveIcon : SpeakerXMarkIcon;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={toggle}
      className={ROOM_CONTROL}
    >
      <Icon aria-hidden className="size-5" />
      <span className="max-[720px]:hidden">{label}</span>
    </button>
  );
}
