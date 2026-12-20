import { getCurrentWindow, UserAttentionType } from "@tauri-apps/api/window";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";

/** A system notification, and the taskbar (or Dock) icon asking for attention until the window is back in front. */
export async function notifyDesktop(title: string, body: string): Promise<void> {
  const allowed = (await isPermissionGranted()) || (await requestPermission()) === "granted";
  if (allowed) sendNotification({ title, body });
  await getCurrentWindow().requestUserAttention(UserAttentionType.Informational);
}
