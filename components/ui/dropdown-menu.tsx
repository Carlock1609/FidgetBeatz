"use client";

import { Check } from "lucide-react";
import { DropdownMenu as Menu } from "radix-ui";
import type { ComponentProps } from "react";
import { useInertBackground } from "@/hooks/use-inert-background";
import { cn } from "@/lib/utils/cn";

/** Shares Radix's controlled/uncontrolled open-state contract across the menu primitives. */
export const DropdownMenu = Menu.Root;
/** Opens a menu with Radix keyboard support and accepts `asChild` to retain the caller's button. */
export const DropdownMenuTrigger = Menu.Trigger;
/** Coordinates mutually exclusive menu options through Radix's value/change contract. */
export const DropdownMenuRadioGroup = Menu.RadioGroup;

/** Menu surface in the stage palette. The app shell is `inert` while it is open. */
export function DropdownMenuContent(props: ComponentProps<typeof Menu.Content>) {
  return (
    <Menu.Portal>
      <MenuSurface {...props} />
    </Menu.Portal>
  );
}

function MenuSurface({ className, sideOffset = 6, ...props }: ComponentProps<typeof Menu.Content>) {
  // Lives inside the portal so it mounts and unmounts with the open menu.
  useInertBackground();
  return (
    <Menu.Content
      sideOffset={sideOffset}
      collisionPadding={12}
      className={cn(
        "z-50 min-w-[220px] overflow-hidden rounded-control border border-border bg-surface-1 p-1.5 text-text shadow-[0_18px_40px_-12px_rgb(0_0_0/0.9)] data-[state=open]:animate-[fb-fade-in_120ms_ease-out]",
        className,
      )}
      {...props}
    />
  );
}

const itemClass =
  "relative flex min-h-11 cursor-default items-center gap-3 rounded-[9px] px-3 text-sm outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-40 data-[highlighted]:bg-surface-2 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset [&_svg]:size-4 [&_svg]:text-muted";

/** A menu action. */
export function DropdownMenuItem({ className, ...props }: ComponentProps<typeof Menu.Item>) {
  return <Menu.Item className={cn(itemClass, className)} {...props} />;
}

/** A selectable menu entry with a check mark. */
export function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof Menu.RadioItem>) {
  return (
    <Menu.RadioItem className={cn(itemClass, "pl-9", className)} {...props}>
      <Menu.ItemIndicator className="absolute left-3 inline-flex">
        <Check className="!text-accent" />
      </Menu.ItemIndicator>
      {children}
    </Menu.RadioItem>
  );
}

/** Renders a non-interactive group heading without adding a selectable menu action. */
export function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof Menu.Label>) {
  return (
    <Menu.Label
      className={cn(
        "px-3 pt-2 pb-1 font-mono text-[10px] tracking-[0.14em] text-muted uppercase",
        className,
      )}
      {...props}
    />
  );
}

/** Visually separates related actions while retaining Radix's accessible separator semantics. */
export function DropdownMenuSeparator({
  className,
  ...props
}: ComponentProps<typeof Menu.Separator>) {
  return <Menu.Separator className={cn("my-1.5 h-px bg-border", className)} {...props} />;
}
