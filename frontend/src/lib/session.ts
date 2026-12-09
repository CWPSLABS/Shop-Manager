import { tokens } from "./api"
import { db } from "./db"
import { sync } from "./sync"

// Returns false if the person changed their mind
export async function signOut(): Promise<boolean> {
  if (navigator.onLine) {
    await Promise.race([sync(), new Promise((resolve) => setTimeout(resolve, 5000))])
  }
  const pending = await db.outbox.count()
  if (
    pending > 0 &&
    !confirm(
      `${pending} change${pending === 1 ? " hasn't" : "s haven't"} synced yet and will stay on this phone until you sign in again. Log out anyway?`,
    )
  ) {
    return false
  }
  tokens.clear()
  return true
}