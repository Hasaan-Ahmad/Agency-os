// Reference data seed: currencies, metric catalog, traffic-source taxonomy.
// Idempotent; safe to run on every deploy.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { CURRENCIES } from "../src/shared/currencies";
import { METRICS, TRAFFIC_SOURCES } from "../src/modules/analytics/domain/catalog";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

async function main() {
  for (const c of CURRENCIES) {
    await prisma.currency.upsert({
      where: { code: c.code },
      create: { code: c.code, name: c.name, minorUnits: c.minorUnits, symbol: c.symbol },
      update: { name: c.name, minorUnits: c.minorUnits, symbol: c.symbol },
    });
  }
  for (const m of METRICS) {
    const data = {
      label: m.label,
      unit: m.unit,
      aggregation: m.aggregation,
      weightMetricKey: m.weightMetricKey ?? null,
      description: m.description,
    };
    await prisma.metricDefinition.upsert({ where: { key: m.key }, create: { key: m.key, ...data }, update: data });
  }
  for (const s of TRAFFIC_SOURCES) {
    await prisma.trafficSource.upsert({ where: { key: s.key }, create: s, update: { label: s.label } });
  }
  console.log(`Seeded ${CURRENCIES.length} currencies, ${METRICS.length} metrics, ${TRAFFIC_SOURCES.length} traffic sources.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
