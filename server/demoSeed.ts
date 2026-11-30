import { prisma } from "./db";
import { OPEN_SLUG, seedOpen } from "../prisma/seedOpen";

const KEY = "open_demo_seeded";

/**
 * Demo instances (the ones carrying the "demo-cup" sample tournament) also get the open-tournament sample,
 * exactly once: if it is deleted later it is not recreated. Set OPEN_DEMO=0 to skip.
 */
export async function ensureOpenDemo() {
  if (process.env.OPEN_DEMO === "0") return;
  if (await prisma.appSetting.findUnique({ where: { key: KEY } })) return;
  if (!(await prisma.tournament.findUnique({ where: { slug: "demo-cup" } }))) return;
  if (await prisma.tournament.findUnique({ where: { slug: OPEN_SLUG } })) {
    await prisma.appSetting.create({ data: { key: KEY, value: "existing" } });
    return;
  }
  await prisma.appSetting.create({ data: { key: KEY, value: new Date().toISOString() } });
  await seedOpen(prisma);
}
