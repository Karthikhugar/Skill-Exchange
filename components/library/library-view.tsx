"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronDown,
  ChevronRight,
  Compass,
  Filter,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react";
import type { Category, EnrichedVideo } from "@/lib/types";
import { cn, SUPPORTED_LANGUAGES } from "@/lib/utils";
import {
  CategoryTreePicker,
  type SelectedCategorySummary,
} from "@/components/shared/category-tree-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/popover";
import { PageMotion, StaggerGrid } from "@/components/shared/motion";
import { VideoCard } from "@/components/shared/video-card";
import { EmptyState } from "@/components/shared/data-states";
import { useT } from "@/components/providers/i18n-provider";

type SortMode = "top_rated" | "newest" | "credibility";

const PAGE_SIZE = 9;

export function LibraryView({
  initialVideos,
  rootCategories,
  categories,
  userTopicIds,
}: {
  initialVideos: EnrichedVideo[];
  rootCategories: Category[];
  categories: Category[];
  userTopicIds: string[];
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { t } = useT();

  const [selectedCategoryId, setSelectedCategoryId] = React.useState<string>(
    searchParams.get("category") || ""
  );
  const [selectedCategorySummary, setSelectedCategorySummary] =
    React.useState<SelectedCategorySummary | null>(null);
  const [selectedLanguage, setSelectedLanguage] = React.useState<string>("All");
  const [minRating, setMinRating] = React.useState<number>(0);
  const [sortBy, setSortBy] = React.useState<SortMode>("credibility");
  const [searchInput, setSearchInput] = React.useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = React.useState<string>("");
  const [page, setPage] = React.useState<number>(1);
  const [mobileDrawerOpen, setMobileDrawerOpen] = React.useState(false);

  // Sync URL ?category= changes (e.g. from Cmd+K palette or Dashboard topic click)
  React.useEffect(() => {
    const paramCat = searchParams.get("category") || "";
    setSelectedCategoryId(paramCat);
    setPage(1);
    if (paramCat) {
      const found = categories.find((c) => c.id === paramCat);
      if (found) {
        setSelectedCategorySummary({
          id: found.id,
          name: found.name,
          type: found.type,
          subject_code: found.subject_code,
        });
      }
    } else {
      setSelectedCategorySummary(null);
    }
  }, [searchParams, categories]);

  // Debounce search input 300ms
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim().toLowerCase());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const selectedCategoryObj = React.useMemo(
    () =>
      selectedCategorySummary ??
      categories.find((c) => c.id === selectedCategoryId) ??
      null,
    [categories, selectedCategoryId, selectedCategorySummary]
  );

  const filteredVideos = React.useMemo(() => {
    const list = initialVideos.filter((v) => {
      if (selectedCategoryId) {
        const ancestors = v.category?.ancestors ?? [];
        const matchesHierarchy =
          v.category_id === selectedCategoryId ||
          ancestors.includes(selectedCategoryId) ||
          v.subject?.id === selectedCategoryId ||
          v.root?.id === selectedCategoryId;
        if (!matchesHierarchy) return false;
      }
      if (selectedLanguage !== "All" && v.language !== selectedLanguage) {
        return false;
      }
      if (minRating > 0 && v.stats.avg_rating < minRating) {
        return false;
      }
      if (debouncedSearch) {
        const hay = [
          v.title,
          v.description,
          v.language,
          v.uploader?.full_name ?? "",
          v.category?.name ?? "",
          v.category?.subject_code ?? "",
          v.subject?.name ?? "",
          v.root?.name ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(debouncedSearch)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "top_rated") {
        if (b.stats.avg_rating !== a.stats.avg_rating) {
          return b.stats.avg_rating - a.stats.avg_rating;
        }
        return b.stats.rating_count - a.stats.rating_count;
      }
      if (sortBy === "newest") {
        return (
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      }
      // credibility
      if (b.stats.credibility_score !== a.stats.credibility_score) {
        return b.stats.credibility_score - a.stats.credibility_score;
      }
      return b.stats.avg_rating - a.stats.avg_rating;
    });
  }, [
    initialVideos,
    selectedCategoryId,
    selectedLanguage,
    minRating,
    debouncedSearch,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredVideos.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageVideos = filteredVideos.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const activeFilterCount =
    (selectedCategoryId ? 1 : 0) +
    (selectedLanguage !== "All" ? 1 : 0) +
    (minRating > 0 ? 1 : 0);

  const resetFilters = () => {
    setSelectedCategoryId("");
    setSelectedCategorySummary(null);
    setSelectedLanguage("All");
    setMinRating(0);
    setSearchInput("");
    setDebouncedSearch("");
    setPage(1);
    router.replace("/library");
  };

  const handleSelectCategory = (
    id: string,
    summary?: SelectedCategorySummary | null
  ) => {
    setSelectedCategoryId(id);
    setSelectedCategorySummary(summary ?? null);
    setPage(1);
    if (id) {
      router.replace(`/library?category=${id}`, { scroll: false });
    } else {
      router.replace("/library", { scroll: false });
    }
  };

  const filterPanelBody = (
    <div className="space-y-6">
      {/* Language Filter */}
      <div className="space-y-2.5">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Language
        </p>
        <div className="flex flex-wrap gap-1.5">
          {["All", ...SUPPORTED_LANGUAGES].map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => {
                setSelectedLanguage(lang);
                setPage(1);
              }}
              className={cn(
                "rounded-xl border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer",
                selectedLanguage === lang
                  ? "border-indigo-500 brand-gradient text-white shadow-sm"
                  : "border-border bg-secondary/40 text-foreground hover:border-indigo-500/40"
              )}
            >
              {lang}
            </button>
          ))}
        </div>
      </div>

      {/* Min Rating Slider */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Minimum rating
          </p>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            {minRating > 0 ? `${minRating.toFixed(1)}+` : "Any"}
          </span>
        </div>
        <Slider
          min={0}
          max={5}
          step={0.5}
          value={[minRating]}
          onValueChange={([val]) => {
            setMinRating(val ?? 0);
            setPage(1);
          }}
        />
      </div>

      {/* Lazy Curriculum Tree Picker (VTU + All Boards) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Curriculum / VTU Tree
          </p>
          {selectedCategoryId && (
            <button
              type="button"
              onClick={() => handleSelectCategory("", null)}
              className="text-[11px] font-medium text-indigo-500 hover:underline cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
        <CategoryTreePicker
          mode="single"
          selectableTypes="any"
          compact
          initialRoots={rootCategories}
          selectedIds={selectedCategoryId ? [selectedCategoryId] : []}
          selectedSummaries={
            selectedCategorySummary ? [selectedCategorySummary] : []
          }
          placeholder="Search VTU code (BCS303) or topic..."
          onChange={(ids, summaries) =>
            handleSelectCategory(ids[0] ?? "", summaries[0] ?? null)
          }
        />
      </div>

      {activeFilterCount > 0 && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={resetFilters}
          className="w-full"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset all filters
        </Button>
      )}
    </div>
  );

  return (
    <PageMotion className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-500">
            {t("library.eyebrow")}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            {t("library.title")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("library.subtitle")}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Badge tone="outline">
            {filteredVideos.length}{" "}
            {filteredVideos.length === 1 ? "lesson" : "lessons"}
          </Badge>
        </div>
      </div>

      {/* Search + Sort + Mobile Filter Button */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t("library.searchPlaceholder")}
            aria-label="Search library"
            className="pl-10 pr-9"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput("")}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setMobileDrawerOpen(true)}
            className="lg:hidden h-11"
          >
            <SlidersHorizontal className="h-4 w-4" />
            {t("library.filters")}
            {activeFilterCount > 0 && (
              <Badge tone="brand" className="ml-1 px-1.5 py-0">
                {activeFilterCount}
              </Badge>
            )}
          </Button>

          <div className="flex items-center gap-2">
            <label htmlFor="sort-select" className="sr-only">
              Sort videos
            </label>
            <select
              id="sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              className="h-11 rounded-xl border border-input bg-card px-3.5 text-sm font-medium text-foreground focus-visible:border-indigo-500"
            >
              <option value="credibility">{t("library.sortBy")}: {t("library.sortCredibility")}</option>
              <option value="top_rated">Sort: Top rated</option>
              <option value="newest">Sort: Newest</option>
            </select>
          </div>
        </div>
      </div>

      {/* Active Filter Chips */}
      {activeFilterCount > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {selectedCategoryObj && (
            <Badge tone="brand" className="gap-1.5 py-1 pl-3 pr-2">
              {selectedCategoryObj.name}
              <button
                type="button"
                onClick={() => handleSelectCategory("")}
                aria-label="Remove category filter"
                className="cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {selectedLanguage !== "All" && (
            <Badge tone="brand" className="gap-1.5 py-1 pl-3 pr-2">
              {selectedLanguage}
              <button
                type="button"
                onClick={() => setSelectedLanguage("All")}
                aria-label="Remove language filter"
                className="cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {minRating > 0 && (
            <Badge tone="brand" className="gap-1.5 py-1 pl-3 pr-2">
              {minRating.toFixed(1)}+ stars
              <button
                type="button"
                onClick={() => setMinRating(0)}
                aria-label="Remove rating filter"
                className="cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
        </div>
      )}

      {/* Main Split: Desktop Sidebar Filters + Card Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[270px_1fr]">
        <aside
          aria-label="Library filters"
          className="hidden h-fit rounded-2xl border border-border/80 bg-card p-5 shadow-sm lg:block sticky top-20"
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Filter className="h-4 w-4 text-indigo-500" />
              Filters
            </h2>
            {activeFilterCount > 0 && (
              <Badge tone="brand">{activeFilterCount} active</Badge>
            )}
          </div>
          {filterPanelBody}
        </aside>

        <div className="space-y-6">
          {pageVideos.length === 0 ? (
            <EmptyState
              icon={<Compass className="h-6 w-6" />}
              title="No matching lessons found"
              description="Try loosening your search query, minimum rating, or selected board/subject filters."
              action={
                <Button variant="outline" size="sm" onClick={resetFilters}>
                  <RotateCcw className="h-4 w-4" />
                  Clear all filters
                </Button>
              }
            />
          ) : (
            <>
              <StaggerGrid className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {pageVideos.map((video) => (
                  <VideoCard key={video.id} video={video} />
                ))}
              </StaggerGrid>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-border/60 pt-4">
                  <p className="text-xs text-muted-foreground">
                    Page {safePage} of {totalPages}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={safePage <= 1}
                      onClick={() => {
                        setPage((p) => Math.max(1, p - 1));
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={safePage >= totalPages}
                      onClick={() => {
                        setPage((p) => Math.min(totalPages, p + 1));
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Mobile Filter Drawer */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/70 backdrop-blur-sm lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Filter library"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div
            className="flex h-full w-full max-w-xs flex-col border-l border-border bg-card p-5 shadow-2xl overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <SlidersHorizontal className="h-4 w-4 text-indigo-500" />
                Filters
              </h2>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close filters"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {filterPanelBody}
            <div className="mt-6 pt-4 border-t border-border">
              <Button
                type="button"
                className="w-full"
                onClick={() => setMobileDrawerOpen(false)}
              >
                Show {filteredVideos.length} results
              </Button>
            </div>
          </div>
        </div>
      )}
    </PageMotion>
  );
}
