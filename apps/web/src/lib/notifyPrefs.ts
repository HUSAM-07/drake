// Which notification categories also pop up as a toast in this browser (a per-device
// convenience; the notification center always has everything).
import type { NotificationCategory } from "@shipwith/core";

const KEY = "shipwith.toastCategories";
const DEFAULT: NotificationCategory[] = ["needs_you"];

export function getToastCategories(): NotificationCategory[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return Array.isArray(v) ? v : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

export function setToastCategories(list: NotificationCategory[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // storage unavailable: the default applies
  }
}
