"use client";

import * as React from "react";
import {
  BookOpen,
  Check,
  ChevronRight,
  Folder,
  GraduationCap,
  Layers,
  Loader2,
  Search,
  X,
} from "lucide-react";
import type { Category, CategoryType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface SelectedCategorySummary {
  id: string;
  name: string;
  type: CategoryType;
  subject_code?: string | null;
  breadcrumb?: string;
}

interface CategoryTreePickerProps {
  mode?: "single" | "multi";
  maxSelected?: number;
  selectableTypes?: CategoryType[] | "any";
  selectedIds: string[];
  selectedSummaries?: SelectedCategorySummary[];
  onChange: (
    ids: string[],
    summaries: SelectedCategorySummary[]
  ) => void;
  initialRoots?: Category[];
  placeholder?: string;
  className?: string;
  compact?: boolean;
}

const TYPE_LABEL: Record<CategoryType, string> = {
  board: "Board",
  level: "Track",
  university: "University",
  scheme: "Scheme",
  branch: "Branch",
  semester: "Semester",
  subject: "Subject",
  module: "Module",
  topic: "Topic",
};

function TypeIcon({ type }: { type: CategoryType }) {
  switch (type) {
    case "university":
    case "board":
    case "level":
      return <GraduationCap className="h-3.5 w-3.5 shrink-0 text-indigo-400" />;
    case "subject":
      return <BookOpen className="h-3.5 w-3.5 shrink-0 text-indigo-400" />;
    case "module":
    case "topic":
      return <Layers className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />;
    default:
      return <Folder className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />;
  }
}

export function CategoryTreePicker({
  mode = "single",
  maxSelected = 2,
  selectableTypes = "any",
  selectedIds,
  selectedSummaries,
  onChange,
  initialRoots,
  placeholder = "Search subject code (e.g. BCS303) or topic...",
  className,
  compact = false,
}: CategoryTreePickerProps) {
  const [search, setSearch] = React.useState("");
  const [searching, setSearching] = React.useState(false);
  const [searchResults, setSearchResults] = React.useState<Category[]>([]);

  // Drill-down navigation stack (breadcrumb trail)
  const [trail, setTrail] = React.useState<Category[]>([]);
  const [childrenCache, setChildrenCache] = React.useState<
    Record<string, Category[]>
  >(() =>
    initialRoots && initialRoots.length > 0
      ? ({ __root__: initialRoots } as Record<string, Category[]>)
      : ({} as Record<string, Category[]>)
  );
  const [loadingKey, setLoadingKey] = React.useState<string | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const [summariesMap, setSummariesMap] = React.useState<
    Record<string, SelectedCategorySummary>
  >(() => {
    const map: Record<string, SelectedCategorySummary> = {};
    for (const s of selectedSummaries ?? []) map[s.id] = s;
    return map;
  });

  React.useEffect(() => {
    if (!selectedSummaries) return;
    setSummariesMap((prev) => {
      const next = { ...prev };
      for (const s of selectedSummaries) next[s.id] = s;
      return next;
    });
  }, [selectedSummaries]);

  const currentParent = trail.length > 0 ? trail[trail.length - 1] : null;
  const currentKey = currentParent ? currentParent.id : "__root__";
  const currentItems = childrenCache[currentKey];

  const loadChildren = React.useCallback(
    async (parentId: string | null) => {
      const key = parentId ?? "__root__";
      setLoadingKey(key);
      setLoadError(null);
      try {
        const qs = parentId ? `?parentId=${encodeURIComponent(parentId)}` : "";
        const res = await fetch(`/api/categories/children${qs}`);
        if (!res.ok) throw new Error("Failed to load categories");
        const json = await res.json();
        setChildrenCache((prev) => ({ ...prev, [key]: json.items ?? [] }));
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : "Could not load items");
      } finally {
        setLoadingKey(null);
      }
    },
    []
  );

  React.useEffect(() => {
    if (currentItems === undefined) {
      void loadChildren(currentParent?.id ?? null);
    }
  }, [currentKey, currentItems, currentParent?.id, loadChildren]);

  // Debounced trigram search
  React.useEffect(() => {
    const q = search.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const typeParam =
          selectableTypes !== "any"
            ? `&types=${encodeURIComponent(selectableTypes.join(","))}`
            : "";
        const res = await fetch(
          `/api/categories/search?q=${encodeURIComponent(q)}&limit=25${typeParam}`
        );
        if (!res.ok) throw new Error("Search failed");
        const json = await res.json();
        if (!cancelled) {
          setSearchResults(json.items ?? []);
        }
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, selectableTypes]);

  const isSelectable = React.useCallback(
    (item: Category) => {
      if (selectableTypes === "any") return true;
      return selectableTypes.includes(item.type);
    },
    [selectableTypes]
  );

  const handleToggleSelect = (item: Category) => {
    const breadcrumb =
      item.breadcrumb ||
      trail.map((t) => t.name).join(" › ");
    const summary: SelectedCategorySummary = {
      id: item.id,
      name: item.name,
      type: item.type,
      subject_code: item.subject_code,
      breadcrumb,
    };

    const nextMap = { ...summariesMap, [item.id]: summary };
    setSummariesMap(nextMap);

    if (mode === "single") {
      if (selectedIds[0] === item.id) {
        onChange([], []);
      } else {
        onChange([item.id], [summary]);
      }
      return;
    }

    // multi mode
    if (selectedIds.includes(item.id)) {
      const nextIds = selectedIds.filter((id) => id !== item.id);
      onChange(
        nextIds,
        nextIds.map((id) => nextMap[id]).filter(Boolean)
      );
    } else if (selectedIds.length < maxSelected) {
      const nextIds = [...selectedIds, item.id];
      onChange(
        nextIds,
        nextIds.map((id) => nextMap[id]).filter(Boolean)
      );
    }
  };

  const handleDrillInto = (item: Category) => {
    setTrail((prev) => [...prev, item]);
  };

  const selectedSet = new Set(selectedIds);
  const showingSearch = search.trim().length >= 2;

  return (
    <div className={cn("space-y-3", className)}>
      {/* Search box */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={placeholder}
          aria-label="Search curriculum categories"
          className="pl-9 pr-8"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Selected chips */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedIds.map((id) => {
            const s = summariesMap[id];
            return (
              <Badge
                key={id}
                tone="brand"
                className="flex max-w-full items-center gap-1.5 px-2.5 py-1 text-xs"
              >
                <span className="truncate">{s?.name ?? "Selected"}</span>
                <button
                  type="button"
                  onClick={() => {
                    const nextIds = selectedIds.filter((x) => x !== id);
                    onChange(
                      nextIds,
                      nextIds.map((x) => summariesMap[x]).filter(Boolean)
                    );
                  }}
                  aria-label={`Remove ${s?.name ?? "selection"}`}
                  className="shrink-0 rounded-full p-0.5 hover:bg-indigo-500/25"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            );
          })}
        </div>
      )}

      {/* Search Results OR Lazy Drill-down Tree */}
      {showingSearch ? (
        <div
          className={cn(
            "rounded-xl border border-border/70 bg-background/40 overflow-y-auto divide-y divide-border/50",
            compact ? "max-h-60" : "max-h-80"
          )}
        >
          {searching ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Searching curriculum...
            </div>
          ) : searchResults.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No subjects or topics matched &ldquo;{search.trim()}&rdquo;.
            </div>
          ) : (
            searchResults.map((item) => {
              const checked = selectedSet.has(item.id);
              const canSelect = isSelectable(item);
              const disabled =
                !canSelect ||
                (mode === "multi" &&
                  !checked &&
                  selectedIds.length >= maxSelected);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleToggleSelect(item)}
                  className={cn(
                    "flex w-full items-start justify-between gap-2 px-3 py-2.5 text-left transition-colors duration-150",
                    checked
                      ? "bg-indigo-500/12 text-foreground"
                      : "hover:bg-accent/50",
                    disabled && "opacity-50 cursor-not-allowed"
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <TypeIcon type={item.type} />
                      <span className="truncate text-sm font-medium">
                        {item.name}
                      </span>
                    </div>
                    {item.breadcrumb && (
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                        {item.breadcrumb}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Badge tone="outline" className="text-[10px]">
                      {TYPE_LABEL[item.type] ?? item.type}
                    </Badge>
                    {checked && (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500 text-white">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-border/70 bg-background/40 overflow-hidden">
          {/* Breadcrumb bar */}
          <div className="flex flex-wrap items-center gap-1 border-b border-border/60 bg-muted/30 px-2.5 py-2 text-xs">
            <button
              type="button"
              onClick={() => setTrail([])}
              className={cn(
                "rounded px-1.5 py-0.5 transition-colors hover:bg-accent",
                trail.length === 0
                  ? "font-semibold text-foreground"
                  : "text-muted-foreground"
              )}
            >
              All Tracks
            </button>
            {trail.map((node, idx) => (
              <React.Fragment key={node.id}>
                <ChevronRight className="h-3 w-3 text-muted-foreground shrink-0" />
                <button
                  type="button"
                  onClick={() => setTrail(trail.slice(0, idx + 1))}
                  className={cn(
                    "max-w-[160px] truncate rounded px-1.5 py-0.5 transition-colors hover:bg-accent",
                    idx === trail.length - 1
                      ? "font-semibold text-foreground"
                      : "text-muted-foreground"
                  )}
                >
                  {node.name}
                </button>
              </React.Fragment>
            ))}
          </div>

          {/* Children list */}
          <div
            className={cn(
              "overflow-y-auto divide-y divide-border/40",
              compact ? "max-h-60" : "max-h-72"
            )}
          >
            {loadingKey === currentKey && !currentItems ? (
              <div className="space-y-2 p-3">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-8 animate-pulse rounded-lg bg-muted/50"
                  />
                ))}
              </div>
            ) : loadError ? (
              <div className="flex flex-col items-center gap-2 py-6 text-xs text-muted-foreground">
                <span>{loadError}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void loadChildren(currentParent?.id ?? null)}
                >
                  Retry
                </Button>
              </div>
            ) : (currentItems ?? []).length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground">
                No sub-categories here.
              </div>
            ) : (
              (currentItems ?? []).map((item) => {
                const checked = selectedSet.has(item.id);
                const canSelect = isSelectable(item);
                const hasKids = item.has_children ?? item.type !== "topic";
                const atLimit =
                  mode === "multi" &&
                  !checked &&
                  selectedIds.length >= maxSelected;

                return (
                  <div
                    key={item.id}
                    className={cn(
                      "flex items-center justify-between gap-2 px-2.5 py-2 transition-colors duration-150",
                      checked ? "bg-indigo-500/12" : "hover:bg-accent/40"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (hasKids && !canSelect) {
                          handleDrillInto(item);
                        } else if (canSelect && !atLimit) {
                          handleToggleSelect(item);
                        } else if (hasKids) {
                          handleDrillInto(item);
                        }
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <TypeIcon type={item.type} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">
                          {item.name}
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                          <span>{TYPE_LABEL[item.type] ?? item.type}</span>
                          {item.credits != null && (
                            <span>{item.credits} credits</span>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      {canSelect && (
                        <button
                          type="button"
                          disabled={atLimit}
                          onClick={() => handleToggleSelect(item)}
                          aria-label={
                            checked
                              ? `Deselect ${item.name}`
                              : `Select ${item.name}`
                          }
                          className={cn(
                            "flex h-7 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors",
                            checked
                              ? "border-indigo-500 bg-indigo-500 text-white"
                              : "border-border/70 bg-background/60 text-foreground hover:border-indigo-500/50",
                            atLimit && "opacity-40 cursor-not-allowed"
                          )}
                        >
                          {checked ? (
                            <>
                              <Check className="h-3 w-3" />
                              Selected
                            </>
                          ) : (
                            "Select"
                          )}
                        </button>
                      )}
                      {hasKids && (
                        <button
                          type="button"
                          onClick={() => handleDrillInto(item)}
                          aria-label={`Browse inside ${item.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-border/60 text-muted-foreground hover:bg-accent hover:text-foreground"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
