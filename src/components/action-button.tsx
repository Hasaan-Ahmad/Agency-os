"use client";
// Runs a bound Server Action from a button. Destructive actions ask for a second
// click instead of a browser dialog.
import { useActionState, useState } from "react";
import type { ActionResult } from "@/platform/errors";
import { Button, type ButtonProps } from "./ui/primitives";

type Action = (state: ActionResult<unknown> | null) => Promise<ActionResult<unknown>>;

export function ActionButton({
  action,
  children,
  confirmText,
  ...props
}: Omit<ButtonProps, "onClick" | "type"> & { action: Action; confirmText?: string }) {
  const [state, run, pending] = useActionState(action, null);
  const [armed, setArmed] = useState(false);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <form
        action={() => {
          if (confirmText && !armed) {
            setArmed(true);
            return;
          }
          setArmed(false);
          run();
        }}
      >
        <Button type="submit" disabled={pending || props.disabled} aria-busy={pending} {...props}>
          {pending ? "Working…" : armed ? confirmText : children}
        </Button>
      </form>
      {state && !state.ok ? (
        <span role="alert" className="text-xs text-danger">
          {state.error}
        </span>
      ) : null}
    </span>
  );
}
