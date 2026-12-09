import { db } from "./db"
import { sync } from "./sync"

export async function createCategoryLocal(rawName: string) {
  const name = rawName.trim()
  if (!name) throw new Error("Enter a category name")

  const clash = await db.categories.filter((c) => c.name.toLowerCase() === name.toLowerCase()).count()
  if (clash > 0) throw new Error("That category already exists")

  const id = crypto.randomUUID()
  await db.transaction("rw", db.categories, db.outbox, async () => {
    await db.categories.add({ id, name, is_active: true, updated_at: new Date().toISOString() })
    await db.outbox.add({
      method: "POST",
      path: "/categories",
      body: { id, name },
      entityId: id,
      label: name,
      created_at: Date.now(),
    })
  })
  void sync()
  return id
}