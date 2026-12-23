let guard: () => boolean = () => true;

export function setUnsavedLeaveGuard(next: (() => boolean) | null): void {
  guard = next ?? (() => true);
}

export function confirmUnsavedLeave(): boolean {
  return guard();
}
