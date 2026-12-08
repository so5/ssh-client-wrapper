//ssh.exe in a ConPTY sometimes stops during its start-up and never exits. spawn it N times and count the runs which do not finish
import { spawn } from "node-pty";

const withN = process.env.STALL_N === "1";
const count = Number(process.env.STALL_COUNT || 3000);
const limit = Number(process.env.STALL_LIMIT || 15000);
const args = withN ? ["-n", "-V"] : ["-V"];
const version = (await import("node-pty/package.json", { with: { type: "json" } })).default.version;
let hung = 0;
let bad = 0;
const t0 = Date.now();
for (let i = 0; i < count; i++) {
  const r = await new Promise((resolve)=>{
    const p = spawn("C:\\Windows\\System32\\OpenSSH\\ssh.exe", args, { name: "xterm-color", cols: 80, rows: 30 });
    let out = "";
    const t = setTimeout(()=>{
      resolve({ hung: true, out });
      try {
        p.kill();
      } catch {}
    }, limit);
    p.onData((d)=>{ out += d; });
    p.onExit(({ exitCode })=>{
      clearTimeout(t);
      const inSocket = p._agent?._inSocket;
      if (inSocket && !inSocket.destroyed) {
        inSocket.destroy();
      }
      p._agent?._conoutSocketWorker?.dispose?.();
      resolve({ hung: false, exitCode, out });
    });
  });
  if (r.hung) {
    hung++;
    console.log(`#${i} HUNG out=${JSON.stringify(r.out).slice(-200)}`);
  } else if (r.exitCode !== 0 || !/OpenSSH/.test(r.out)) {
    bad++;
    console.log(`#${i} BAD exit=${r.exitCode} out=${JSON.stringify(r.out).slice(-200)}`);
  }
  if (i % 500 === 0) {
    console.log(`progress ${i} hung=${hung} bad=${bad} ${Math.round((Date.now() - t0) / 1000)}s`);
  }
}
console.log(`RESULT node-pty=${version} n=${withN} count=${count} hung=${hung} bad=${bad} elapsed=${Math.round((Date.now() - t0) / 1000)}s`);
process.exit(0);
