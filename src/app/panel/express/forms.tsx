"use client";
import { Field, FormError, FormNotice, Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/submit-button";
import { useFormAction } from "@/components/use-form-action";
import { EXPRESS_TYPES } from "@/lib/shared/express";
import { addToExpress, createExpress } from "./actions";

function TypeField({ id }: { id: string }) {
  return (
    <Field label="Tipo" htmlFor={id}>
      <Select id={id} name="type" defaultValue={EXPRESS_TYPES[0].v}>
        {EXPRESS_TYPES.map((t) => (
          <option key={t.v} value={t.v}>
            {t.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function NewExpressForm() {
  const { state, onSubmit, pending } = useFormAction(createExpress);
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <FormError message={state?.error} />
      <Field label="Nombre" htmlFor="ex-name">
        <Input id="ex-name" name="name" required maxLength={120} placeholder="Ej.: Movilidad de tobillos" />
      </Field>
      <TypeField id="ex-type" />
      <SubmitButton forcePending={pending} pendingText="Creando…">
        Crear y sumar ejercicios
      </SubmitButton>
    </form>
  );
}

export function AddExpressForm({ workouts }: { workouts: { id: string; name: string }[] }) {
  const { state, onSubmit, pending } = useFormAction(addToExpress);
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <FormError message={state?.error} />
      <FormNotice message={state?.ok} />
      <Field label="Sesión" htmlFor="ex-workout">
        <Select id="ex-workout" name="workout" defaultValue="">
          <option value="">Elegí una…</option>
          {workouts.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </Select>
      </Field>
      <TypeField id="ex-type2" />
      <SubmitButton variant="secondary" forcePending={pending} pendingText="Sumando…">
        Sumar a Express
      </SubmitButton>
    </form>
  );
}
