import { Collections } from "../config/database.js";
import { NotificationDoc } from "../types/index.js";

export async function createNotification(input: {
  userId: string;
  title: string;
  message: string;
  type: NotificationDoc["type"];
  link?: string;
}): Promise<void> {
  try {
    await Collections.notifications().insertOne({
      ...input,
      isRead: false,
      createdAt: new Date(),
    });
  } catch (err) {
    // Notification failure should never break primary business transaction
    console.error("Failed to create notification:", err);
  }
}
