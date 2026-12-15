"use client";

import { useRef } from "react";

export type ListFilter = {
  name: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
};

// The row of filter pills and the search box above a list, as in Jobber.
// Choosing a filter applies it straight away; search applies on Enter.
export function ListFilters({
  action,
  filters,
  q = "",
  searchLabel,
  keep = {},
}: {
  action: string;
  filters: ListFilter[];
  q?: string;
  searchLabel?: string; // left out: no search box
  keep?: Record<string, string>; // other values in the address to hold on to
}) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={action} className="list-filters" role="search">
      {Object.entries(keep).map(([name, value]) =>
        value ? <input key={name} type="hidden" name={name} value={value} /> : null,
      )}
      {filters.map((filter) => (
        // Keyed by value so the box follows the address (Back button, links).
        <label key={`${filter.name}:${filter.value}`} className={`filter-pill${filter.value ? " active" : ""}`}>
          <span>{filter.label}</span>
          <select
            name={filter.name}
            defaultValue={filter.value}
            onChange={() => formRef.current?.requestSubmit()}
          >
            {filter.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      {searchLabel && (
        <input
          key={`q:${q}`}
          type="search"
          name="q"
          defaultValue={q}
          placeholder={`${searchLabel}…`}
          aria-label={searchLabel}
          className="list-filters-search"
        />
      )}
    </form>
  );
}
