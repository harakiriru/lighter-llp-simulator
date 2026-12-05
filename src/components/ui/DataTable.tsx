import { useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { cn } from '../../lib/cn';

interface DataTableProps<TData> {
  data: TData[];
  columns: ColumnDef<TData, unknown>[];
  highlightRow?: (row: TData) => boolean;
  defaultSorting?: SortingState;
  className?: string;
}

export function DataTable<TData>({
  data,
  columns,
  highlightRow,
  defaultSorting = [],
  className,
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>(defaultSorting);

  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className={cn('w-full overflow-x-auto', className)}>
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id} className="border-b border-white/[0.08]">
              {headerGroup.headers.map((header, idx) => {
                const canSort = header.column.getCanSort();
                const sorted = header.column.getIsSorted();
                const isFirst = idx === 0;
                return (
                  <th
                    key={header.id}
                    className={cn(
                      'py-2.5 text-[11px] font-medium text-[#71717A] select-none whitespace-nowrap',
                      isFirst ? 'pr-3 text-left' : 'px-1.5 text-right',
                      idx === headerGroup.headers.length - 1 && 'pr-0',
                      canSort && 'cursor-pointer transition-colors hover:text-[#E4E4E7]'
                    )}
                    onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                  >
                    <span
                      className={cn(
                        'inline-flex items-center gap-1',
                        !isFirst && 'justify-end'
                      )}
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                      {canSort && (
                        <span className="text-[#52525B]">
                          {sorted === 'asc' ? (
                            <ArrowUp className="h-3 w-3 text-[#FAFAFA]" />
                          ) : sorted === 'desc' ? (
                            <ArrowDown className="h-3 w-3 text-[#FAFAFA]" />
                          ) : (
                            <ArrowUpDown className="h-2.5 w-2.5 opacity-60" />
                          )}
                        </span>
                      )}
                    </span>
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody className="divide-y divide-white/[0.05]">
          {table.getRowModel().rows.map((row) => {
            const highlighted = highlightRow ? highlightRow(row.original) : false;
            return (
              <tr
                key={row.id}
                className={cn(
                  'transition-colors',
                  highlighted
                    ? 'bg-[#3B82F6]/[0.08]'
                    : 'hover:bg-white/[0.025]'
                )}
              >
                {row.getVisibleCells().map((cell, idx) => {
                  const isFirst = idx === 0;
                  return (
                    <td
                      key={cell.id}
                      className={cn(
                        'py-2.5 whitespace-nowrap',
                        isFirst
                          ? 'pr-3 text-left font-medium text-[#FAFAFA]'
                          : 'px-1.5 text-right font-mono-num text-[#D4D4D8]',
                        idx === row.getVisibleCells().length - 1 && 'pr-0'
                      )}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
