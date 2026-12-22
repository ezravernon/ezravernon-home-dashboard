"use client";

import { Icon } from "./Icons";
import { MorphPopover } from "./MorphPopover";

export type SelectOption = { value: string; label: string; color?: string };

/** The dashboard's dropdown. The field itself grows into the list of options. */
export function Select({
  value,
  options,
  onChange,
  ariaLabel,
  disabled,
  width,
}: {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  disabled?: boolean;
  width?: number;
}) {
  const current = options.find((o) => o.value === value);
  const name = (o?: SelectOption) => (
    <>
      {o?.color && <i className="cal-dot" style={{ background: o.color }} />}
      <span className="select-label">{o?.label ?? "Choose…"}</span>
    </>
  );
  return (
    <span className="select" style={width ? { width } : undefined}>
      <MorphPopover
        className="select-field"
        popup="listbox"
        ariaLabel={ariaLabel && `${ariaLabel}: ${current?.label ?? "not set"}`}
        disabled={disabled}
        trigger={<>{name(current)}<Icon name="down" size={16} /></>}
      >
        {(close) =>
          options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              className="morph-item"
              onClick={() => {
                if (o.value !== value) onChange(o.value);
                close();
              }}
            >
              {name(o)}
              {o.value === value && <Icon name="check" size={16} />}
            </button>
          ))
        }
      </MorphPopover>
    </span>
  );
}
