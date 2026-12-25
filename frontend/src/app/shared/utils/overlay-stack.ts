/** Các cửa sổ đang mở, cái mở sau nằm cuối. Phím Esc chỉ đóng cái trên cùng. */
const stack: object[] = [];

export function trackOverlay(owner: object, open: boolean): void {
  const i = stack.indexOf(owner);
  if (open && i < 0) stack.push(owner);
  else if (!open && i >= 0) stack.splice(i, 1);
}

export function isTopOverlay(owner: object): boolean {
  return stack.length > 0 && stack[stack.length - 1] === owner;
}
