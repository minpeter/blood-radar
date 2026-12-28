import { useMemo, useState } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp } from "lucide-react";
import type { BloodProjectItem, BuilderProfile } from "../data/types";
import {
  formatNumber,
  formatReleaseTag,
  formatShortDate,
} from "../lib/format";
import { BuilderAvatar } from "./BuilderAvatar";

interface ProjectTableProps {
  projects: BloodProjectItem[];
  builderMap: Map<string, BuilderProfile>;
  onSelect: (slug: string) => void;
}

const columnHelper = createColumnHelper<BloodProjectItem>();

const COLUMN_CLASS: Record<string, string> = {
  builders: "hidden sm:table-cell",
  name: "w-full max-w-0",
  bloodLoc: "hidden text-right tabular-nums sm:table-cell",
  stars: "text-right tabular-nums",
  latestRelease: "hidden md:table-cell",
  category: "hidden lg:table-cell",
  pushedAt: "hidden text-right tabular-nums xl:table-cell",
};

export function ProjectTable({
  projects,
  builderMap,
  onSelect,
}: ProjectTableProps) {
  const [sorting, setSorting] = useState<SortingState>([
    { id: "stars", desc: true },
  ]);

  const columns = useMemo(
    () => [
      columnHelper.accessor("name", {
        header: "Project",
        cell: (info) => {
          const p = info.row.original;
          return (
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <span className="blood-heading truncate text-[15px] text-ink">
                  {p.name}
                </span>
                {p.official && (
                  <span className="shrink-0 text-xs font-medium text-blood-lit lg:hidden">
                    Core
                  </span>
                )}
                {p.live?.isNewlyDiscovered && (
                  <span className="shrink-0 text-xs font-medium text-ink-2">
                    New
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-[13px] text-ink-3">
                {p.tagline}
              </p>
            </div>
          );
        },
      }),
      columnHelper.accessor("category", {
        header: "Category",
        cell: (info) => (
          <span
            className={
              info.row.original.official ? "text-blood-lit" : "text-ink-2"
            }
          >
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor("builders", {
        header: "Builder",
        enableSorting: false,
        cell: (info) => {
          const lead = info.getValue()[0];
          if (!lead) return "—";
          return (
            <span className="flex items-center gap-2">
              <BuilderAvatar
                src={builderMap.get(lead.handle.toLowerCase())?.avatar}
                name={lead.name}
                handle={lead.handle}
                className="portrait-mono h-5 w-5"
                alt=""
              />
              <span className="font-mono-tech max-w-32 truncate text-xs text-ink-2 lg:max-w-none">
                @{lead.handle}
              </span>
            </span>
          );
        },
      }),
      columnHelper.accessor("latestRelease", {
        header: "Release",
        cell: (info) => (
          <span
            title={info.getValue() ?? undefined}
            className="font-mono-tech block max-w-24 truncate text-xs text-ink-2 xl:max-w-44"
          >
            {formatReleaseTag(info.getValue()) || "—"}
          </span>
        ),
      }),
      columnHelper.accessor((row) => row.bloodLoc ?? -1, {
        id: "bloodLoc",
        header: "Blood LOC",
        cell: (info) => (
          <span className="text-ink-2">
            {formatNumber(info.row.original.bloodLoc)}
          </span>
        ),
      }),
      columnHelper.accessor("stars", {
        header: "Stars",
        cell: (info) => {
          const delta = info.row.original.live?.starDelta ?? 0;
          return (
            <>
              <span className="font-medium text-ink">
                {formatNumber(info.getValue())}
              </span>
              {/* Fixed slot, so a daily delta never pushes the numeral off its column */}
              <span className="inline-block w-11 text-xs text-blood-lit">
                {delta > 0 ? `+${formatNumber(delta)}` : ""}
              </span>
            </>
          );
        },
      }),
      columnHelper.accessor("pushedAt", {
        header: "Updated",
        cell: (info) => (
          <span className="text-ink-3">{formatShortDate(info.getValue())}</span>
        ),
      }),
    ],
    [builderMap],
  );

  const table = useReactTable({
    data: projects,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <table className="w-full border-collapse text-left text-[13px] whitespace-nowrap">
      <thead>
        {table.getHeaderGroups().map((hg) => (
          <tr key={hg.id} className="border-b border-rule">
            {hg.headers.map((header) => {
              const sorted = header.column.getIsSorted();
              const canSort = header.column.getCanSort();
              const label = flexRender(
                header.column.columnDef.header,
                header.getContext(),
              );
              return (
                <th
                  key={header.id}
                  aria-sort={
                    sorted === "asc"
                      ? "ascending"
                      : sorted === "desc"
                        ? "descending"
                        : canSort
                          ? "none"
                          : undefined
                  }
                  className={`font-medium text-ink-3 last:pr-0 ${header.column.id === "stars" ? "xl:pr-6" : "pr-6"} ${COLUMN_CLASS[header.column.id] ?? ""}`}
                >
                  {canSort ? (
                    <button
                      type="button"
                      onClick={header.column.getToggleSortingHandler()}
                      className={`tap h-11 hover:text-ink ${sorted ? "text-ink" : ""} ${header.column.id === "stars" ? "pr-11" : ""}`}
                    >
                      {label}
                      {sorted === "asc" && (
                        <ArrowUp className="h-3.5 w-3.5 text-blood-lit" />
                      )}
                      {sorted === "desc" && (
                        <ArrowDown className="h-3.5 w-3.5 text-blood-lit" />
                      )}
                    </button>
                  ) : (
                    label
                  )}
                </th>
              );
            })}
          </tr>
        ))}
      </thead>
      <tbody>
        {table.getRowModel().rows.map((row) => (
          <tr
            key={row.id}
            tabIndex={0}
            onClick={() => onSelect(row.original.slug)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(row.original.slug);
              }
            }}
            className="cursor-pointer border-b border-rule-2 transition-colors hover:bg-white/[0.04] focus-visible:-outline-offset-2"
          >
            {row.getVisibleCells().map((cell) => (
              <td
                key={cell.id}
                className={`py-3 align-middle last:pr-0 ${cell.column.id === "stars" ? "xl:pr-6" : "pr-6"} ${COLUMN_CLASS[cell.column.id] ?? ""}`}
              >
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
