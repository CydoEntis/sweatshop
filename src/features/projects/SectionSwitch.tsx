import { useState } from "react";
import { Experimental } from "../../shared/ui/Experimental";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { useDismiss } from "../../shared/ui/useClickAway";

/** The sidebar's sections; Factory, Tickets and Pull requests also fill the main pane. */
export type Section = "projects" | "bots" | "factory" | "tickets" | "pulls";

/** How a badge reads: red needs you, copper waits on you, yellow is picked, neutral is just busy. */
export type Tone = "needs" | "copper" | "amber" | "quiet";

/** `experimental` marks a section that works but isn't finished yet. */
export type SectionInfo = { id: Section; icon: string; label: string; desc: string; count: number; tone: Tone; unread?: boolean; experimental?: boolean };

const HOW_IT_WORKS = "https://github.com/CydoEntis/sweatshop#readme";

/** A section that wants a look: one with a badge, or with unread news. */
const calling = (s: SectionInfo) => (s.count > 0 && s.tone !== "quiet") || Boolean(s.unread);

/**
 * The switch at the top of the sidebar: the open section by name, and a menu of all of them with
 * their badges. While it's shut, a dot per other section that wants a look keeps those visible.
 */
export function SectionSwitch({ sections, current, onSection, onSettings }: { sections: SectionInfo[]; current: Section; onSection: (s: Section) => void; onSettings: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const here = sections.find((s) => s.id === current) ?? sections[0]!;
  const dots = sections.filter((s) => s.id !== current && calling(s));
  const pick = (s: Section) => {
    setOpen(false);
    onSection(s);
  };

  return (
    <div className="sec-switch" ref={ref}>
      <button type="button" className={`sec-btn${open ? " open" : ""}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Stroke d={here.icon} size={16} width={2} />
        <span className="disp it sec-name">{here.label}</span>
        {here.experimental && <Experimental compact />}
        <span className="grow" />
        {!open && dots.length > 0 && (
          <span className="sec-dots" aria-label={`Also wanting a look: ${dots.map((s) => s.label).join(", ")}`}>
            {dots.map((s) => (
              <span key={s.id} className={`sec-dot ${s.count > 0 ? s.tone : "needs"}`} />
            ))}
          </span>
        )}
        <span className="sec-chev" style={{ transform: open ? "rotate(-90deg)" : "rotate(90deg)" }}>
          <Stroke d={ICON.chevron} size={9} width={3.2} />
        </span>
      </button>
      {open && (
        <div className="pop-menu sec-menu msgin" role="menu" aria-label="Sections">
          {sections.map((s) => (
            <button key={s.id} type="button" role="menuitemradio" aria-checked={s.id === current} className={`sec-item${s.id === current ? " on" : ""}`} onClick={() => pick(s.id)}>
              <span className="sec-icon">
                <Stroke d={s.icon} size={15} width={2} />
              </span>
              <span className="sec-text">
                <span className="sec-label">
                  {s.label}
                  {s.experimental && <Experimental compact />}
                </span>
                <span className="sec-desc">{s.desc}</span>
              </span>
              {s.count > 0 ? <span className={`sec-badge ${s.tone}`}>{s.count}</span> : s.unread ? <span className="sec-dot needs" /> : null}
            </button>
          ))}
          <span className="menu-gap" role="separator" />
          <div className="sec-foot">
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setOpen(false);
                onSettings();
              }}
            >
              <Stroke d={ICON.gear} size={14} />
              Settings
            </button>
            <a role="menuitem" className="menu-item" href={HOW_IT_WORKS} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
              <span className="sec-q">?</span>
              How it works
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
