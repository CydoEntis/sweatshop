import { useCallback, useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../rage/fx";
import { loadSettings, saveSettings } from "../../shared/storage";
import type { Settings } from "../../shared/types";
import { applyScale, applyTheme, applyType } from "./theme";

/** The boss's settings, saved and applied to the page as they change. */
export function useSettings() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [systemReduced, setSystemReduced] = useState(prefersReducedMotion);

  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => applyTheme(settings.theme), [settings.theme]);
  useEffect(() => applyScale(settings.uiScale), [settings.uiScale]);
  useEffect(() => applyType(settings.font, settings.chatSize, settings.chatWidth), [settings.font, settings.chatSize, settings.chatWidth]);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setSystemReduced(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);

  const patchSettings = useCallback((patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })), []);

  return {
    settings,
    setSettings,
    patchSettings,
    settingsRef,
    systemReduced,
    /** Effects off: the system asks for reduced motion, or the boss turned them off in Settings. */
    reduced: systemReduced || settings.effects === "off",
  };
}
