import { useEffect, useState } from "react";
import { comboOf, isMac, showCombo, usable } from "../../shared/keys";
import { DEFAULT_KEYS } from "../../shared/storage";
import type { Keys } from "../../shared/types";
import { Seg } from "./controls";

type Action = Exclude<keyof Keys, "send">;

const ACTIONS: { id: Action; name: string }[] = [
  { id: "palette", name: "Command palette (jump anywhere, run anything)" },
  { id: "newProject", name: "New project" },
  { id: "shutUp", name: "Shut up (stop the foreman and crew)" },
  { id: "floor", name: "Open or close the floor" },
  { id: "voice", name: "Start or stop a voice order" },
];

const SEND_KEYS: { id: Keys["send"]; name: string }[] = [
  { id: "enter", name: "Enter sends · Shift+Enter new line" },
  { id: "modEnter", name: `${isMac ? "⌘" : "Ctrl+"}Enter sends · Enter new line` },
];

/** Why a combo can't do this action, if it can't. */
function comboProblem(combo: string, action: Action, keys: Keys): string | undefined {
  if (!usable(combo)) return `${showCombo(combo)} types text or is needed by the message box. Use Ctrl or Alt with it.`;
  const taken = ACTIONS.find((a) => a.id !== action && keys[a.id] === combo);
  return taken && `${showCombo(combo)} already does "${taken.name}".`;
}

export function Shortcuts({ keys, onKeys }: { keys: Keys; onKeys: (keys: Keys) => void }) {
  const [listening, setListening] = useState<Action>();
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      const combo = comboOf(e);
      if (!combo) return;
      e.preventDefault();
      e.stopPropagation();
      const wrong = comboProblem(combo, listening, keys);
      setProblem(wrong);
      if (wrong) return;
      setListening(undefined);
      onKeys({ ...keys, [listening]: combo });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [keys, listening, onKeys]);

  return (
    <div className="col gap14">
      <div className="col gap4">
        {ACTIONS.map((a) => (
          <div key={a.id} className="key-row">
            <span className="grow">{a.name}</span>
            <button
              type="button"
              className={`kbd-btn${listening === a.id ? " on" : ""}`}
              onClick={() => {
                setProblem(undefined);
                setListening(listening === a.id ? undefined : a.id);
              }}
            >
              {listening === a.id ? "Press keys…" : showCombo(keys[a.id])}
            </button>
            <button type="button" className="link small" disabled={keys[a.id] === DEFAULT_KEYS[a.id]} onClick={() => onKeys({ ...keys, [a.id]: DEFAULT_KEYS[a.id] })}>
              Reset
            </button>
          </div>
        ))}
      </div>
      {problem && <p className="err small">{problem}</p>}
      <div className="col gap6">
        <span className="strong">Sending an order</span>
        <Seg label="How to send" wide value={keys.send} options={SEND_KEYS} onPick={(send) => onKeys({ ...keys, send })} />
      </div>
      <p className="small dim">Esc always closes a menu, a dialog or an employee's session first.</p>
    </div>
  );
}
