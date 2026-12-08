import * as React from "react";
import { cn } from "@/lib/utils";

const TableStickyContext = React.createContext(false);

function Table({ stickyHeader = false, className, ...props }: React.ComponentProps<"table"> & { stickyHeader?: boolean }) {
  return (
    <TableStickyContext.Provider value={stickyHeader}>
      <div className={cn("relative w-full", stickyHeader ? "overflow-visible" : "overflow-x-auto")}> 
        <table className={cn("w-full caption-bottom text-sm", className)} {...props} />
      </div>
    </TableStickyContext.Provider>
  );
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  const stickyHeader = React.useContext(TableStickyContext);
  return (
    <thead
      className={cn(
        "[&_tr]:border-b",
        stickyHeader && "sticky top-0 z-10 bg-card shadow-[0_1px_0_var(--border)]",
        className
      )}
      {...props}
    />
  );
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return <tbody className={cn("[&_tr:last-child]:border-0", className)} {...props} />;
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return <tr className={cn("border-b transition-colors hover:bg-muted/50", className)} {...props} />;
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th className={cn("h-10 px-2 align-middle font-medium whitespace-nowrap text-foreground", className)} {...props} />
  );
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return <td className={cn("p-2 align-middle", className)} {...props} />;
}

export { Table, TableHeader, TableBody, TableRow, TableHead, TableCell };
