import { CircleAlert } from 'lucide-react';

/**
 * The one inline field error. It sits directly under the field it is about, as a plain sentence
 * that says what to type. An icon goes with the colour, so the colour never carries it alone.
 * Renders nothing when there is no message, so a caller can always place it.
 */
export function FieldError({ id, message }: { id: string; message?: string | null }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 flex items-start gap-1 text-xs leading-snug text-negative">
      <CircleAlert size={13} aria-hidden className="mt-px shrink-0" />
      <span>{message}</span>
    </p>
  );
}

/** What the field itself carries while its error shows: the invalid mark and the tie to the sentence. */
export function fieldErrorProps(id: string, message?: string | null) {
  return message ? ({ 'aria-invalid': true, 'aria-describedby': id } as const) : {};
}

/** Added to a field's classes while its error shows. */
export const FIELD_INVALID_CLASS = 'border-negative focus:border-negative';
