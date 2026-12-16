import * as host from "@precursor/host";

export interface DropdownOption {
  value: string;
  label: string;
  /** Shown after the label, muted (a voice's "HD", say). */
  suffix?: string;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  options: readonly DropdownOption[];
  ariaLabel: string;
  size?: "sm" | "md";
  searchable?: boolean;
  /** Stretch to the field's width (settings fields) rather than fit the label. */
  fullWidth?: boolean;
}

const native = {
  md: "w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-text",
  sm: "rounded-md border border-border bg-bg px-2 py-1 text-xs text-text",
};

/** The app's dropdown when the host has it, a plain one on an older Precursor. */
export function Dropdown({ value, onChange, options, ariaLabel, size = "md", searchable, fullWidth = size === "md" }: Props) {
  const Select = host.Select;
  if (Select) {
    return (
      <Select
        value={value}
        onChange={onChange}
        ariaLabel={ariaLabel}
        size={size}
        fullWidth={fullWidth}
        searchable={searchable}
        options={options.map((o) => ({
          value: o.value,
          label: o.label,
          suffix: o.suffix ? <span className="text-xs text-muted">{o.suffix}</span> : undefined,
        }))}
      />
    );
  }
  return (
    <select className={native[size]} aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.suffix ? `${o.label} · ${o.suffix}` : o.label}
        </option>
      ))}
    </select>
  );
}
