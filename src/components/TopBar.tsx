import { compactNumber, dollars } from "../lib/format";

type Props = {
  tokens: number;
  costUsd: number;
  ragePrompts: number;
  onSettings: () => void;
};

export function TopBar({ tokens, costUsd, ragePrompts, onSettings }: Props) {
  return (
    <header className="topbar">
      <div className="hazard" aria-hidden />
      <div className="topbar-row">
        <h1 className="logo">
          SWEATSHOP<span className="logo-sub">rage prompting floor</span>
        </h1>
        <dl className="meters">
          <div className="meter burn" title="Tokens the providers reported for every worker, fired ones included">
            <dt>Tokens burned</dt>
            <dd>{compactNumber(tokens)}</dd>
          </div>
          {costUsd > 0 && (
            <div className="meter" title="Claude Code reports cost at API rates, even on a subscription">
              <dt>Claude, API rate</dt>
              <dd>{dollars(costUsd)}</dd>
            </div>
          )}
          <div className="meter" title="Prompts sent at LIVID or UNHINGED">
            <dt>Rage prompts</dt>
            <dd>{ragePrompts}</dd>
          </div>
        </dl>
        <button type="button" className="btn ghost" onClick={onSettings}>
          Settings
        </button>
      </div>
    </header>
  );
}
