"use client";

import {
  useTransition,
  type ButtonHTMLAttributes,
  type MouseEvent,
} from "react";

type RowActionButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type"
> & {
  /**
   * Runs inside a transition, so the spinner stays up until the server action
   * and the dashboard refresh it triggers have both rendered.
   * Call `event.preventDefault()` in `onClick` to skip it.
   */
  action: () => Promise<unknown> | void;
};

export default function RowActionButton({
  action,
  onClick,
  children,
  ...rest
}: RowActionButtonProps) {
  const [pending, startTransition] = useTransition();

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    onClick?.(event);
    if (event.defaultPrevented || pending) return;
    startTransition(async () => {
      await action();
    });
  }

  return (
    <button
      {...rest}
      type="button"
      onClick={handleClick}
      aria-busy={pending || undefined}
    >
      <span className="relative inline-flex items-center justify-center">
        <span
          className={`inline-flex items-center justify-center gap-1.5${
            pending ? " invisible" : ""
          }`}
        >
          {children}
        </span>
        {pending && (
          <span className="absolute inset-0 flex items-center justify-center">
            <span
              className="h-4 w-4 shrink-0 rounded-full border-2 border-current border-t-transparent animate-spin"
              aria-hidden
            />
          </span>
        )}
      </span>
    </button>
  );
}
