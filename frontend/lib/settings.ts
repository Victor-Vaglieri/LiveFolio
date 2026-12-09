import { db } from "./db";

export async function initSettingsTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS settings (
      key VARCHAR(255) PRIMARY KEY,
      value TEXT
    );
  `);

  const defaults = [
    { key: "hire_status", value: "available" },
    { key: "company_name", value: "" },
    {
      key: "bio",
      value:
        "Software Engineer focused on Back-end Development, Data Engineering, and Applied AI. Building REST APIs, event-driven architectures, ETL pipelines, and intelligent LLM/RAG systems.",
    },
    { key: "role", value: "Back-end Developer | Data Engineering & AI" },
    {
      key: "featured_projects",
      value:
        "Victor-Vaglieri/NFSe-Plat,Victor-Vaglieri/PNCP-Data-Pipeline,Victor-Vaglieri/DataOps-Hub,Victor-Vaglieri/LiveFolio,Victor-Vaglieri/AI-DE-S,Victor-Vaglieri/kube-backlab",
    },
  ];

  for (const item of defaults) {
    await db.query(
      `
      INSERT INTO settings (key, value) VALUES ($1, $2)
      ON CONFLICT (key) DO NOTHING;
    `,
      [item.key, item.value]
    );
  }
}

export async function getSetting(key: string, defaultValue: string = ""): Promise<string> {
  try {
    const res = await db.query("SELECT value FROM settings WHERE key = $1", [key]);
    return res.rows.length > 0 ? res.rows[0].value : defaultValue;
  } catch (e) {
    return defaultValue;
  }
}

export async function getAllSettings(): Promise<Record<string, string>> {
  try {
    const res = await db.query("SELECT key, value FROM settings");
    return res.rows.reduce((acc, row) => ({ ...acc, [row.key]: row.value }), {});
  } catch (e) {
    return {};
  }
}
