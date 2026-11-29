import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
} from "node:fs";
import path from "node:path";
import { backup, DatabaseSync } from "node:sqlite";

function verify(db) {
  if (
    db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok" ||
    db.prepare("PRAGMA foreign_key_check").get()
  ) {
    throw new Error("Verifica di integrità SQLite fallita.");
  }
}

function pending(db, migrations) {
  const history = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='_prisma_migrations'",
    )
    .get();
  if (!history)
    throw new Error("Archivio privo della cronologia delle migrazioni Mantis.");
  const installed = db
    .prepare(
      "SELECT migration_name, checksum, finished_at FROM _prisma_migrations WHERE rolled_back_at IS NULL ORDER BY started_at, migration_name",
    )
    .all();
  const names = readdirSync(migrations, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  for (const [index, row] of installed.entries()) {
    if (!row.finished_at || row.migration_name !== names[index]) {
      throw new Error(
        "Cronologia delle migrazioni incompleta o incompatibile con questa versione.",
      );
    }
    const sql = readFileSync(
      path.join(migrations, names[index], "migration.sql"),
      "utf8",
    ).replace(/\r\n/g, "\n");
    if (
      ![sql, sql.replace(/\n/g, "\r\n")].some(
        (text) =>
          createHash("sha256").update(text).digest("hex") === row.checksum,
      )
    ) {
      throw new Error("Migrazione modificata: " + names[index]);
    }
  }
  return installed.length < names.length;
}

export async function prepareDatabase({ database, schema, cli, backups, cache }) {
  mkdirSync(path.dirname(database), { recursive: true });
  const migrations = path.join(path.dirname(schema), "migrations");
  const url = "file:" + database.replaceAll("\\", "/");
  let saved;
  if (existsSync(database)) {
    const source = new DatabaseSync(database, { readOnly: true });
    try {
      if (!pending(source, migrations)) return url;
      mkdirSync(backups, { recursive: true });
      const name =
        "mantis-" +
        new Date().toISOString().replace(/:/g, "-") +
        "-" +
        randomUUID() +
        ".db";
      const dest = path.join(backups, name);
      try {
        await backup(source, dest + ".tmp");
        const copy = new DatabaseSync(dest + ".tmp", { readOnly: true });
        try {
          verify(copy);
        } finally {
          copy.close();
        }
        renameSync(dest + ".tmp", dest);
        saved = dest;
      } finally {
        rmSync(dest + ".tmp", { force: true });
      }
    } finally {
      source.close();
    }
  }
  const target = existsSync(database)
    ? database
    : database + "." + randomUUID() + ".tmp";
  try {
    if (target !== database) new DatabaseSync(target).close();
    execFileSync(
      process.execPath,
      [cli, "migrate", "deploy", "--schema", schema],
      {
        env: {
          ...process.env,
          DATABASE_URL: "file:" + target.replaceAll("\\", "/"),
          CHECKPOINT_DISABLE: "1",
          PRISMA_HIDE_UPDATE_MESSAGE: "1",
          CACHE_DIR: cache,
        },
        stdio: ["ignore", "pipe", "pipe"],
        encoding: "utf8",
        windowsHide: true,
      },
    );
    const migrated = new DatabaseSync(target, { readOnly: true });
    try {
      verify(migrated);
      if (pending(migrated, migrations))
        throw new Error("Migrazioni ancora in attesa.");
    } finally {
      migrated.close();
    }
    if (target !== database) renameSync(target, database);
  } catch (cause) {
    const output = [cause?.stdout, cause?.stderr]
      .filter(Boolean)
      .join("\n")
      .trim();
    const detail =
      cause instanceof Error && cause.message ? ": " + cause.message : "";
    const captured = output ? "\n" + output : "";
    throw new Error(
      "Preparazione del database fallita." +
        detail +
        captured +
        (saved ? " Backup verificato: " + saved : ""),
      { cause },
    );
  } finally {
    if (target !== database) rmSync(target, { force: true });
  }
  return url;
}
