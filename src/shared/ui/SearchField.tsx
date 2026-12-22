import { ICON, Stroke } from "./Icons";

/** A search box with its magnifier inside, on the left. */
export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <label className="search-field">
      <Stroke d={ICON.search} size={13} />
      <input className="field" aria-label={placeholder} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
