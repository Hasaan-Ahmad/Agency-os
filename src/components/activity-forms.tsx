"use client";
import { useState } from "react";
import type { ActionResult } from "@/platform/errors";
import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "./form";
import { Button } from "./ui/primitives";

type FormAction = (state: ActionResult<unknown> | null, formData: FormData) => Promise<ActionResult<unknown>>;

export function LogActivityForm({ action, types, nowLocal }: { action: FormAction; types: { value: string; label: string }[]; nowLocal: string }) {
  const [showNext, setShowNext] = useState(false);
  return (
    <ActionForm action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField name="typeId" label="Type" options={types} />
        <TextField name="occurredAt" label="When" type="datetime-local" defaultValue={nowLocal} />
        <TextField name="durationMinutes" label="Minutes" inputMode="numeric" />
      </div>
      <TextField name="subject" label="Subject" required placeholder="What happened?" />
      <TextAreaField name="description" label="Notes" rows={3} />
      {showNext ? (
        <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
          <TextField name="nextActionText" label="Next action" placeholder="e.g. Send proposal" />
          <TextField name="nextActionDue" label="Due" type="date" hint="Creates a task for you." />
        </div>
      ) : (
        <button type="button" className="text-sm text-accent hover:underline" onClick={() => setShowNext(true)}>
          + Add a next action
        </button>
      )}
      <SubmitButton>Log activity</SubmitButton>
    </ActionForm>
  );
}

export function EditActivityForm({ action, subject, description }: { action: FormAction; subject: string; description: string | null }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        Edit
      </Button>
    );
  return (
    <ActionForm action={action} className="mt-2 w-full space-y-2">
      <TextField name="subject" label="Subject" defaultValue={subject} required />
      <TextAreaField name="description" label="Notes" defaultValue={description ?? ""} rows={3} />
      <div className="flex gap-2">
        <SubmitButton size="sm">Save</SubmitButton>
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </ActionForm>
  );
}

export function QuickTaskForm({ action, members, defaultAssignee }: { action: FormAction; members: { value: string; label: string }[]; defaultAssignee: string }) {
  return (
    <ActionForm action={action} className="grid gap-3 sm:grid-cols-[1fr_9rem_7rem_10rem_auto] sm:items-end">
      <TextField name="title" label="Task" required placeholder="e.g. Call back about pricing" />
      <TextField name="dueDate" label="Due date" type="date" />
      <TextField name="dueTime" label="Time" type="time" />
      <SelectField name="assigneeUserId" label="Assignee" defaultValue={defaultAssignee} options={members} />
      <SubmitButton>Add</SubmitButton>
    </ActionForm>
  );
}

export function TaskCheckbox({ done, toggle, label }: { done: boolean; toggle: () => Promise<void>; label: string }) {
  return (
    <form action={toggle}>
      <button
        type="submit"
        aria-label={done ? `Reopen ${label}` : `Complete ${label}`}
        className={`flex h-5 w-5 items-center justify-center rounded border ${done ? "border-positive bg-positive text-white" : "border-line hover:border-accent"}`}
      >
        {done ? "✓" : ""}
      </button>
    </form>
  );
}
