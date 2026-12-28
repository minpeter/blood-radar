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
  formatLoc,
  formatNumber,
  formatReleaseTag,
  formatShortDate,
} from "../lib/format";

interface ProjectTableProps {
  projects: BloodProjectItem[];
  builderMap: Map<string, BuilderProfile>;
  onSelect: (slug: string) => void;
}

const columnHelper = createColumnHelper<BloodProjectItem>();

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
            <div className="min-w-[240px]">
              <div className="flex items-center gap-2">
                <span className="font-medium text-white group-hover:text-white">
                  {p.name}
                </span>
                {p.official && (
                  <span className="font-mono-tech border border-[#dc1f3a]/55 bg-[#dc1f3a]/12 px-1.5 py-0.5 text-[9px] uppercase tracking-[0.08em] text-[#ff5a70]">
                    Core
                  </span>
                )}
                {p.live?.isNewlyDiscovered && (
                  <span className="font-mono-tech border border-white/25 px-1.5 py-0.5 text-[9px] uppercase tracking-[0.08em] text-white/80">
                    New
                  </span>
                )}
              </div>
              <p className="mt-1 truncate max-w-[360px] text-xs text-white/64">
                {p.tagline}
              </p>
            </div>
          );
        },
      }),
      columnHelper.accessor("category", {
        header: "Category",
        cell: (info) => (
          <span className="text-xs text-white/66">{info.getValue()}</span>
        ),
      }),
      columnHelper.accessor("builders", {
        header: "Builder",
        enableSorting: false,
        cell: (info) => {
          const lead = info.getValue()[0];
          const prof = lead
            ? builderMap.get(lead.handle.toLowerCase())
            : undefined;
          return (
            <div className="flex items-center gap-2.5">
              {prof && (
                <img
                  src={prof.avatar}
                  alt={lead.name}
                  className="portrait-mono h-5 w-5 rounded-full object-cover"
                />
              )}
              <span className="text-xs text-white/66">
                {lead ? `@${lead.handle}` : "—"}
              </span>
            </div>
          );
        },
      }),
      columnHelper.accessor((row) => row.bloodLoc ?? -1, {
        id: "bloodLoc",
        header: "Blood LOC",
        cell: (info) => (
          <span className="font-mono-tech text-xs text-white/68">
            {formatLoc(info.row.original.bloodLoc)}
          </span>
        ),
      }),
      columnHelper.accessor("stars", {
        header: "Stars",
        cell: (info) => {
          const p = info.row.original;
          return (
            <span className="inline-flex items-center gap-1.5 font-mono-tech text-xs text-white/80">
              <span>
                {info.getValue() > 0 ? formatNumber(info.getValue()) : "—"}
              </span>
              {p.live && p.live.starDelta > 0 && (
                <span className="text-[10px] text-[#ff5a70]">
                  +{formatNumber(p.live.starDelta)}
                </span>
              )}
            </span>
          );
        },
      }),
      columnHelper.accessor("latestRelease", {
        header: "Release",
        cell: (info) => (
          <span className="font-mono-tech text-xs text-white/64">
            {formatReleaseTag(info.getValue()) || "—"}
          </span>
        ),
      }),
      columnHelper.accessor("pushedAt", {
        header: "Updated",
        cell: (info) => (
          <span className="font-mono-tech text-xs text-white/58">
            {formatShortDate(info.getValue())}
          </span>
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
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id} className="border-b border-white/[0.14]">
              {hg.headers.map((header) => {
                const sorted = header.column.getIsSorted();
                const canSort = header.column.getCanSort();
                return (
                  <th
                    key={header.id}
                    onClick={
                      canSort
                        ? header.column.getToggleSortingHandler()
                        : undefined
                    }
                    className={`py-3 pr-4 blood-eyebrow text-white/62 ${
                      canSort
                        ? "cursor-pointer select-none hover:text-white"
                        : ""
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {flexRender(
                        header.column.columnDef.header,
                        header.getContext(),
                      )}
                      {sorted === "asc" && (
                        <ArrowUp className="h-3 w-3 text-[#dc1f3a]" />
                      )}
                      {sorted === "desc" && (
                        <ArrowDown className="h-3 w-3 text-[#dc1f3a]" />
                      )}
                    </span>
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
              onClick={() => onSelect(row.original.slug)}
              className="group cursor-pointer border-b border-white/[0.07] transition-colors hover:bg-white/[0.03]"
            >
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id} className="py-4 pr-4 align-middle">
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
