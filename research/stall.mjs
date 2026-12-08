//ssh.exe in a ConPTY sometimes stops during its start-up and never exits (scw avoids it with -n).
//spawn it again and again for STALL_SECONDS and count the runs which do not finish
import { spawn } from "node-pty";

const withN = process.env.STALL_N === "1";
const mode = process.env.STALL_MODE || "version";
const seconds = Number(process.env.STALL_SECONDS || 900);
const limit = Number(process.env.STALL_LIMIT || 15000);
//version: ssh -V, refused: connect to a closed port (more of the start-up and the network code runs)
const key = process.env.STALL_KEY;
const user = process.env.STALL_USER;
const base = mode === "login" ? ["-i", key, "-oStrictHostKeyChecking=no", "-oUserKnownHostsFile=NUL", "-oNumberOfPasswordPrompts=1", "-l", user, "localhost", "echo", "hello"] : mode === "refused" ? ["-oBatchMode=yes", "-oStrictHostKeyChecking=no", "-oUserKnownHostsFile=NUL", "-p", "1", "127.0.0.1", "true"] : ["-V"];
const args = withN ? ["-n", ...base] : base;
const version = (await import("node-pty/package.json", { with: { type: "json" } })).default.version;
let hung = 0;
let bad = 0;
let uncaught = 0;
let i = 0;
process.on("uncaughtException", (e)=>{
  uncaught++;
  console.log(`UNCAUGHT #${i} ${e.message}`);
});
const t0 = Date.now();
while (Date.now() - t0 < seconds * 1000) {
  const r = await new Promise((resolve)=>{
    let p;
    try {
      p = spawn("C:\\Windows\\System32\\OpenSSH\\ssh.exe", args, { name: "xterm-color", cols: 80, rows: 30 });
    } catch (e) {
      resolve({ spawnError: e.message, out: "" });
      return;
    }
    let out = "";
    let done = false;
    const finish = (v)=>{
      if (!done) {
        done = true;
        clearTimeout(t);
        resolve({ out, ...v });
      }
    };
    const t = setTimeout(()=>{
      finish({ hung: true });
      try {
        p.kill();
      } catch {}
    }, limit);
    p.onData((d)=>{ out += d; });
    p.onExit(({ exitCode })=>{
      try {
        p._agent?._inSocket?.destroy();
        p._agent?._conoutSocketWorker?.dispose?.();
      } catch {}
      finish({ hung: false, exitCode });
    });
  });
  const okExit = mode === "login" ? r.exitCode === 0 && /hello/.test(r.out) : mode === "refused" ? r.exitCode === 255 : r.exitCode === 0 && /OpenSSH/.test(r.out);
  if (r.hung) {
    hung++;
    console.log(`#${i} HUNG out=${JSON.stringify(r.out).slice(-200)}`);
  } else if (r.spawnError || !okExit) {
    bad++;
    console.log(`#${i} BAD ${r.spawnError || `exit=${r.exitCode}`} out=${JSON.stringify(r.out).slice(-200)}`);
  }
  i++;
  if (i % 500 === 0) {
    console.log(`progress ${i} hung=${hung} bad=${bad} ${Math.round((Date.now() - t0) / 1000)}s`);
  }
}
console.log(`RESULT node-pty=${version} mode=${mode} n=${withN} count=${i} hung=${hung} bad=${bad} uncaught=${uncaught} elapsed=${Math.round((Date.now() - t0) / 1000)}s`);
process.exit(0);
