import * as React from "react";

/**
 * A slip's one field, its unit and its main button in one frame. The button's column is fixed, or
 * under the field on a phone (`stack`), so neither what is typed nor the button's words change the
 * field's width. The field and its unit take focus as one.
 */
export function SlipField({
  bad,
  stack = false,
  unit,
  action,
  ...input
}: {
  /** What is typed cannot be used. */
  bad: boolean;
  stack?: boolean;
  unit: string;
  action: React.ReactNode;
} & Omit<React.ComponentProps<"input">, "type" | "autoComplete" | "className" | "aria-invalid">) {
  return (
    <div
      className={`grid gap-1 rounded-sheet border-ink [&>*:last-child]:px-2 ${
        stack ? "md:grid-cols-[minmax(0,1fr)_9.5rem]" : "grid-cols-[minmax(0,1fr)_9.5rem]"
      } ${bad ? "border-2 p-[3px]" : "border p-1"}`}
    >
      <span className="flex min-w-0 items-center rounded-print has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ink">
        <input
          {...input}
          type="text"
          autoComplete="off"
          aria-invalid={bad || undefined}
          className="h-14 min-w-0 flex-1 bg-transparent pr-2 pl-3 text-lede font-semibold text-carbon tabular-nums outline-none placeholder:text-faded disabled:text-faded"
        />
        <span className="pr-3 text-note text-faded">{unit}</span>
      </span>
      {action}
    </div>
  );
}
