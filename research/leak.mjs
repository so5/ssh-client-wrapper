//does node-pty leave conhost.exe processes and worker threads behind when ptys exit?
//strategy "none": do nothing, "release": what lib/util.js releasePty() does
import { spawn } from "node-pty";
import { execFileSync } from "child_process";

const strategy = process.env.LEAK_STRATEGY || "none";
const count = Number(process.env.LEAK_COUNT || 300);
const ps = (cmd)=>execFileSync("powershell", ["-NoProfile", "-Command", cmd]).toString().trim();
const conhosts = ()=>Number(ps("(Get-Process conhost -ErrorAction SilentlyContinue | Measure-Object).Count"));
const threads = ()=>Number(ps(`(Get-Process -Id ${process.pid}).Threads.Count`));
const version = (await import("node-pty/package.json", { with: { type: "json" } })).default.version;

const base = { conhost: conhosts(), threads: threads(), rssMB: Math.round(process.memoryUsage().rss / 1048576) };
for (let i = 0; i < count; i++) {
  await new Promise((resolve)=>{
    const p = spawn("C:\\Windows\\System32\\cmd.exe", ["/c", "exit", "0"], { name: "xterm-color", cols: 80, rows: 30 });
    p.onData(()=>{});
    p.onExit(()=>{
      if (strategy === "release") {
        const inSocket = p._agent?._inSocket;
        if (inSocket && !inSocket.destroyed) {
          inSocket.destroy();
        }
        p._agent?._conoutSocketWorker?.dispose?.();
      }
      resolve();
    });
  });
}
await new Promise((r)=>{ setTimeout(r, 5000); });
const end = { conhost: conhosts(), threads: threads(), rssMB: Math.round(process.memoryUsage().rss / 1048576) };
console.log(`RESULT node-pty=${version} strategy=${strategy} count=${count} conhost +${end.conhost - base.conhost} threads +${end.threads - base.threads} rss +${end.rssMB - base.rssMB}MB (base ${JSON.stringify(base)} end ${JSON.stringify(end)})`);
process.exit(0);
