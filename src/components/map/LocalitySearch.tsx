import { useMemo, useState, type KeyboardEvent } from "react";
import { Search, X } from "lucide-react";
import type { LocalityDensity } from "@/data/types";

interface LocalitySearchProps {
  localities: LocalityDensity[];
  onSelect: (localityId: string) => void;
}

/**
 * Search places by locality name. Never matches ward numbers.
 */
export function LocalitySearch({ localities, onSelect }: LocalitySearchProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    // Numbers are never a locality search key.
    if (/^[\d\s.-]+$/.test(q)) return [];
    return localities
      .filter((locality) => locality.name.toLowerCase().includes(q))
      .slice(0, 8);
  }, [localities, query]);

  const choose = (id: string) => {
    onSelect(id);
    setQuery("");
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && matches.length > 0) {
      event.preventDefault();
      choose(matches[0].id);
    } else if (event.key === "Escape") {
      setOpen(false);
      setQuery("");
    }
  };

  return (
    <div className="locality-search pointer-events-auto relative w-[220px]">
      <div className="flex items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 py-1.5 shadow-card">
        <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={1.8} />
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
          placeholder="Search locality…"
          aria-label="Search locality"
          className="w-full bg-transparent text-[11.5px] text-foreground outline-none placeholder:text-muted-foreground"
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear locality search"
            onClick={() => {
              setQuery("");
              setOpen(false);
            }}
            className="rounded p-0.5 text-muted-foreground hover:text-foreground"
          >
            <X className="h-3 w-3" />
          </button>
        ) : null}
      </div>

      {open && query.trim() ? (
        <div className="absolute left-0 right-0 top-[calc(100%+4px)] overflow-hidden rounded-lg border border-border bg-white py-1 shadow-card">
          {matches.length > 0 ? (
            matches.map((locality) => (
              <button
                key={locality.id}
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(locality.id)}
                className="block w-full px-2.5 py-1.5 text-left text-[11.5px] text-foreground hover:bg-secondary"
              >
                {locality.name}
              </button>
            ))
          ) : (
            <p className="px-2.5 py-1.5 text-[10.5px] text-muted-foreground">
              No locality found. Search by place name only.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
