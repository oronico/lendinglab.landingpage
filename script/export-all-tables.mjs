import pg from "pg";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error(
    "Set DATABASE_URL to the database's connection string, then run this again.\n" +
      "On Railway, copy DATABASE_PUBLIC_URL from the Postgres service's Variables tab.",
  );
  process.exit(1);
}

const useSsl = process.argv.includes("--ssl");
const outDir = resolve(`lending-lab-export-${new Date().toISOString().slice(0, 10)}`);
if (existsSync(outDir)) {
  console.error(`${outDir} already exists. Move or rename it, then run this again.`);
  process.exit(1);
}

const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

function cell(value) {
  if (value === null || value === undefined) return "";
  let s;
  if (value instanceof Date) s = value.toISOString();
  else if (Buffer.isBuffer(value)) s = value.toString("base64");
  else if (typeof value === "object") s = JSON.stringify(value);
  else s = String(value);
  if (/^[=+\-@\t\r]/.test(s) && !PLAIN_NUMBER.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(fields, rows) {
  const lines = [fields.map(cell).join(",")];
  for (const row of rows) lines.push(fields.map((f) => cell(row[f])).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

const client = new pg.Client({
  connectionString: url,
  ssl: useSsl ? { rejectUnauthorized: false } : undefined,
});

try {
  await client.connect();
} catch (err) {
  console.error(`Could not connect: ${err.message}`);
  if (!useSsl) console.error("If the database requires SSL, run this again with --ssl.");
  process.exit(1);
}

const summary = [];
try {
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const { rows: tables } = await client.query(
    `SELECT table_schema, table_name
       FROM information_schema.tables
      WHERE table_type = 'BASE TABLE'
        AND table_schema NOT IN ('pg_catalog', 'information_schema')
      ORDER BY table_schema, table_name`,
  );
  if (tables.length === 0) {
    console.error("The database has no tables. Check that DATABASE_URL points at the right database.");
    process.exit(1);
  }

  mkdirSync(outDir);
  for (const { table_schema: schema, table_name: table } of tables) {
    const name = `${client.escapeIdentifier(schema)}.${client.escapeIdentifier(table)}`;
    const result = await client.query(`SELECT * FROM ${name}`);
    const fields = result.fields.map((f) => f.name);
    const file = schema === "public" ? `${table}.csv` : `${schema}.${table}.csv`;
    writeFileSync(join(outDir, file), toCsv(fields, result.rows));
    summary.push({ table: schema === "public" ? table : `${schema}.${table}`, rows: result.rowCount, file });
  }
  await client.query("COMMIT");
} finally {
  await client.end();
}

writeFileSync(join(outDir, "_summary.csv"), toCsv(["table", "rows", "file"], summary));
console.log(`Saved ${summary.length} tables to ${outDir}`);
for (const s of summary) console.log(`  ${s.table}: ${s.rows} rows`);
