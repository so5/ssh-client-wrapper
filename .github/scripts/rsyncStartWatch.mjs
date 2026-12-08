/*
 * Watch of rsync start failures on Windows (see .github/workflows/rsync_start_watch.yml)
 *
 * Runs rsync through the library on purpose, and records how each run ended:
 *  - "ok" cases must succeed. If one fails with err.code START_FAILED, the detection worked (a real start failure was caught);
 *    if one fails without it, a failure was NOT detected.
 *  - "fail" cases are usual errors of rsync (exit code 1 with a message, 23, 11, ...). They must be rejected WITHOUT err.code START_FAILED:
 *    with START_FAILED, the detection is a false positive.
 * the process exits with 1 on a false positive, a not detected failure or an unexpected success.
 *
 * environment: TEST_HOST, TEST_PORT, TEST_USER, TEST_KEYFILE (as the integration tests), WATCH_ROUNDS (default 2),
 *              WATCH_LOG (JSON lines are appended), GITHUB_STEP_SUMMARY, GITHUB_OUTPUT (set by GitHub Actions)
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { send, recv } from "../../lib/rsyncExec.js";
import { sshExec, disconnect } from "../../lib/sshExec.js";

const rounds = Number(process.env.WATCH_ROUNDS || 2);
const logFile = process.env.WATCH_LOG || path.join(os.tmpdir(), "rsync-start-watch.jsonl");
const hostInfo = {
  host: process.env.TEST_HOST,
  user: process.env.TEST_USER,
  port: Number(process.env.TEST_PORT || 22),
  keyFile: process.env.TEST_KEYFILE,
  noStrictHostKeyChecking: true,
  useControlMaster: false,
  maxRetry: 1,
  masterPty: null
};
const runId = `${process.env.GITHUB_RUN_ID || "local"}-${process.pid}`;
const localDir = await fs.mkdtemp(path.join(os.tmpdir(), "scw-watch-"));
const localFile = path.join(localDir, "foo");
const localDst = path.join(localDir, "dst");
const remoteDir = `scw-watch-${runId}`;
await fs.writeFile(localFile, "foo\n");
await fs.mkdir(localDst);
await sshExec(hostInfo, `mkdir -p ${remoteDir}/empty`, 60);

const cases = [
  { name: "send a file", expect: "ok", run: ()=>{
    return send(hostInfo, [localFile], `${remoteDir}/empty`, [], 60);
  } },
  { name: "receive a file", expect: "ok", run: ()=>{
    return recv(hostInfo, [`${remoteDir}/empty/foo`], localDst, [], 60);
  } },
  //exit code 1 with a message of rsync
  { name: "send with an unknown option", expect: "fail", run: ()=>{
    return send(hostInfo, [localFile], `${remoteDir}/empty`, ["--no-such-option"], 60);
  } },
  //exit code 11 or so: the directory can not be created (/proc is not writable on Linux and MSYS2)
  { name: "send to a directory which can not be created", expect: "fail", run: ()=>{
    return send(hostInfo, [localFile], "/proc/scw-watch/dst/", [], 60);
  } },
  { name: "receive a file which does not exist", expect: "fail", run: ()=>{
    return recv(hostInfo, [`${remoteDir}/empty/nothing`], localDst, [], 60);
  } }
];

const records = [];
for (let round = 0; round < rounds; round++) {
  for (const c of cases) {
    const startedAt = Date.now();
    const rec = { time: new Date().toISOString(), runId, round, name: c.name, expect: c.expect };
    try {
      await c.run();
      rec.outcome = "ok";
    } catch (e) {
      rec.outcome = e.code === "START_FAILED" ? "START_FAILED" : "error";
      rec.rt = e.rt;
      rec.code = e.code;
      rec.message = e.message;
    }
    rec.elapsedMs = Date.now() - startedAt;
    //the verdict of this watch
    if (c.expect === "ok") {
      rec.verdict = { ok: "pass", START_FAILED: "start failure detected", error: "NOT DETECTED" }[rec.outcome];
    } else {
      rec.verdict = { ok: "UNEXPECTED SUCCESS", START_FAILED: "FALSE POSITIVE", error: "pass" }[rec.outcome];
    }
    records.push(rec);
    await fs.appendFile(logFile, `${JSON.stringify(rec)}\n`);
    console.log(JSON.stringify(rec));
  }
}
await sshExec(hostInfo, `rm -rf ${remoteDir}`, 60).catch(console.error);
await disconnect(hostInfo);
await fs.rm(localDir, { recursive: true, force: true });

const count = (v)=>{
  return records.filter((r)=>{
    return r.verdict === v;
  }).length;
};
const detected = count("start failure detected");
const bad = records.filter((r)=>{
  return !["pass", "start failure detected"].includes(r.verdict);
});
const summary = [
  `### rsync start watch: ${records.length} runs, pass ${count("pass")}, start failure detected ${detected}, problems ${bad.length}`,
  ...records.filter((r)=>{
    return r.verdict !== "pass";
  }).map((r)=>{
    return `- ${r.verdict}: ${r.name} (outcome ${r.outcome}, rt ${r.rt}, ${r.elapsedMs} ms, ${r.message || ""})`;
  }),
  ""
].join("\n");
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) {
  await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
}
if (process.env.GITHUB_OUTPUT) {
  await fs.appendFile(process.env.GITHUB_OUTPUT, `anomaly=${detected > 0 || bad.length > 0}\n`);
}
if (detected > 0) {
  console.log(`::warning::${detected} start failure(s) of rsync were detected`);
}
process.exitCode = bad.length > 0 ? 1 : 0;
process.exit();
