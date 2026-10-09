export type ValueChangeEvent = Event | { target: { value: string } };
export type CheckedChangeEvent = Event | { target: { checked: boolean } };

export function changedValue(event: ValueChangeEvent): string {
  const target = event.target;
  return target && "value" in target && typeof target.value === "string" ? target.value : "";
}
export function changedChecked(event: CheckedChangeEvent): boolean {
  const target = event.target;
  return !!(target && "checked" in target && target.checked === true);
}
