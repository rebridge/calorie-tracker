import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";

/** Page header: an optional back link, a large title with a subtitle under it, and round buttons on the right. */
export function LargeTitle({
  title,
  subtitle,
  back,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  back?: { to: string; label: string };
  actions?: ReactNode;
}) {
  return (
    <header className="pt-2 pb-3">
      <div className="flex min-h-11 items-center justify-between">
        {back ? (
          <Link to={back.to} className="-ml-2 flex h-11 items-center pr-2 text-[1.0625rem] text-tint">
            <ChevronLeft className="size-7" strokeWidth={2.2} />
            {back.label}
          </Link>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">{actions}</div>
      </div>
      <h1 className="text-[2.125rem] leading-tight font-bold tracking-tight">{title}</h1>
      {subtitle && <p className="text-[0.9375rem] text-label-2">{subtitle}</p>}
    </header>
  );
}

/** Round grey icon button for a page header. */
export function HeaderButton({
  label,
  children,
  className,
  ...props
}: { label: string; children: ReactNode } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      className={cn("grid size-9 place-items-center rounded-full bg-fill text-tint disabled:text-label-3", className)}
      {...props}
    >
      {children}
    </button>
  );
}

/** Label above a group, with an optional action on the right. */
export function SectionHeader({ children, action, id }: { children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="mt-6 mb-1.5 flex items-baseline justify-between px-4">
      <h2 id={id} className="section-label">
        {children}
      </h2>
      {action}
    </div>
  );
}

/** A white rounded group of rows. */
export function Group({ className, children, ...props }: React.ComponentProps<"div">) {
  return (
    <div className={cn("group-box", className)} {...props}>
      {children}
    </div>
  );
}

/**
 * One row of a group: an icon tile, a title and subtitle, and something on the right. With `onClick` it's a button.
 * Hairlines between rows start after the icon.
 */
export function Row({
  icon,
  title,
  subtitle,
  right,
  onClick,
  className,
  label,
}: {
  icon?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  onClick?: () => void;
  className?: string;
  label?: string;
}) {
  const body = (
    <>
      {icon && <span className="grid size-9 shrink-0 place-items-center rounded-[0.6rem] bg-tint-soft text-lg">{icon}</span>}
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-[1.0625rem] leading-snug">{title}</span>
        {subtitle && <span className="block truncate text-[0.8125rem] text-label-2">{subtitle}</span>}
      </span>
      {right && <span className="shrink-0 text-right">{right}</span>}
    </>
  );
  const classes = cn(
    "row-sep flex min-h-14 w-full items-center gap-3 px-4 py-2.5",
    icon ? "[--sep-inset:3.75rem]" : "[--sep-inset:1rem]",
    onClick && "active:bg-fill",
    className,
  );
  return onClick ? (
    <button type="button" onClick={onClick} aria-label={label} className={classes}>
      {body}
    </button>
  ) : (
    <div className={classes}>{body}</div>
  );
}

/** iOS sheet nav bar: Cancel on the left, a centred title, the main action on the right. */
export function SheetBar({
  title,
  description,
  onCancel,
  cancelLabel = "Cancel",
  action,
}: {
  title: string;
  description?: string;
  onCancel: () => void;
  cancelLabel?: string;
  action?: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center px-4 pt-1 pb-2">
      <button type="button" onClick={onCancel} className="h-11 justify-self-start text-[1.0625rem] text-tint">
        {cancelLabel}
      </button>
      <DrawerTitle className="text-[1.0625rem] font-semibold">{title}</DrawerTitle>
      <span className="justify-self-end">{action}</span>
      <DrawerDescription className="sr-only">{description ?? title}</DrawerDescription>
    </div>
  );
}

/** Bold tinted text button for a sheet bar's right side. */
export function SheetAction({ children, ...props }: React.ComponentProps<"button">) {
  return (
    <button className="h-11 text-[1.0625rem] font-semibold text-tint disabled:text-label-3" {...props}>
      {children}
    </button>
  );
}

/** iOS segmented control. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex rounded-[0.6rem] bg-fill p-0.5", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-8 flex-1 rounded-[0.5rem] text-[0.8125rem] font-medium transition-colors",
            value === o.value && "bg-group font-semibold shadow-sm",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
