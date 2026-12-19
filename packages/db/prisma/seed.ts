import { config as loadDotenv } from "dotenv";
import { createPrismaClient } from "../src/index.js";

loadDotenv({ path: new URL("../../../.env", import.meta.url) });

async function main(): Promise<void> {
  const connectionString = process.env["DATABASE_URL"];
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to run seed");
  }

  const prisma = createPrismaClient(connectionString);
  try {
    await prisma.storeSetting.upsert({
      where: { key: "brand.identity" },
      update: {},
      create: {
        key: "brand.identity",
        valueJson: {
          name: "Aura Elite Clothing",
          currency: "INR",
          locale: "en-IN",
          timezone: "Asia/Kolkata",
        },
      },
    });
    console.info("Seeded base store settings (Phase 1).");
  } finally {
    await prisma.$disconnect();
  }
}

void main();
