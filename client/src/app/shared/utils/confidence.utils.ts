export const isValidConfidence = (value: unknown): boolean =>
  /^(?:100|[1-9]?[0-9])$/.test(String(value));

export function blockNonDigit(event: KeyboardEvent): void {
  if (event.key.length === 1 && !/[0-9]/.test(event.key) && !event.ctrlKey && !event.metaKey)
    event.preventDefault();
}
