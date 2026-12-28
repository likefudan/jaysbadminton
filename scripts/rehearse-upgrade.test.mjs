// node --test scripts/*.test.mjs : which backups the rehearsal before a release takes (rehearse-upgrade.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { groupBackupKey, openGroupBackup } from "./open-group-backup.mjs";
import { newest, plain, sealGroupBackup } from "./rehearse-upgrade.mjs";

const at = (group, time, size = 10) => ({ key: `${group}/202612${time}.json.gz.enc`, size });

test("the newest backup of each group, the directory first, then the largest groups", () => {
  const objects = [
    at("small", "10T000000.000Z", 5),
    at("large", "03T000000.000Z", 900),
    at("large", "24T093434.110Z", 950),
    at("large", "10T000000.000Z", 990),
    at("directory", "17T000000.000Z", 1),
    at("directory", "24T000000.000Z", 2),
    at("middle", "24T000000Z", 50),
    // Not a backup: left where it is.
    { key: "moved-sbbc/export.sql", size: 5000 },
    { key: "large/20261225T000000.000Z.json.gz.enc.part", size: 5000 },
    { key: "UPPER/20261224T000000.000Z.json.gz.enc", size: 5000 },
    // Saved by an object that was never told its name, under its own id: not a group.
    at("7e9d6eb131cefd640fa77a4e3e5295f2577b6dc862fb5272c7f48e382185b9ba", "28T144106.215Z", 5000),
  ];
  const { files, left } = newest(objects);
  assert.deepEqual(
    files.map((f) => f.key),
    [
      at("directory", "24T000000.000Z").key,
      at("large", "24T093434.110Z").key,
      at("middle", "24T000000Z").key,
      at("small", "10T000000.000Z").key,
    ],
  );
  assert.equal(left, 0);
  // With more groups than one release rehearses, the smallest wait; the directory is always there.
  const two = newest(objects, 2);
  assert.deepEqual(
    two.files.map((f) => f.group),
    ["directory", "large", "middle"],
  );
  assert.equal(two.left, 1);
  assert.deepEqual(
    newest([at("only", "24T000000.000Z")]).files.map((f) => f.group),
    ["only"],
  );
  assert.deepEqual(newest([]), { files: [], left: 0 });
});

test("a file sealed for the run opens as the website's own do, under its name and key only", () => {
  const key = groupBackupKey("backup-key", "groups");
  const json = JSON.stringify({ migrations: [{ name: "0001_init.sql", applied_at: "x" }], tables: [], counters: [] });
  const name = "abc/20261224T000000.000Z.json.gz.enc";
  const file = sealGroupBackup(json, name, key);
  assert.equal(openGroupBackup(file, name, key), json);
  assert.throws(() => openGroupBackup(file, "other/20261224T000000.000Z.json.gz.enc", key));
  assert.throws(() => openGroupBackup(file, name, groupBackupKey("backup-key", "groups-test")));
  // Never the same bytes twice.
  assert.notDeepEqual(sealGroupBackup(json, name, key), file);
});

test("what failed is said on one short line", () => {
  assert.equal(plain("a\n  b\tc"), "a b c");
  assert.equal(plain("x".repeat(1000)).length, 300);
});
