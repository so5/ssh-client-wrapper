//setup test framework
import { expect } from "chai";

//testee
import { connect, disconnect } from "../../lib/sshExec.js";
import { useFakeSsh } from "../testUtil/fakeSsh.js";

describe("test the shell of the master pty of a successful connection (with a fake ssh)", function () {
  this.timeout(20000);
  const fake = useFakeSsh();
  const isAlive = (pid)=>{
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };

  //ssh is often still running in the foreground when the login is known to have succeeded.
  //What is typed into the shell at that time is read by ssh, not by the shell.
  it("should end the shell by disconnect() even if ssh is still running", async ()=>{
    await fake.write([
      "case \"$*\" in",
      "  *-Ocheck*) exit 255;;",
      "esac",
      "for last; do :; done",
      "sleep 0.1",
      "echo \"$last\"",
      "timeout 1 head -n 1 > /dev/null",
      "exit 0"
    ]);
    const hostInfo = { host: "example", user: "foo", masterPty: null, useControlMaster: true, ControlPersistDir: fake.dir };
    await connect(hostInfo, 10);
    const { pid } = hostInfo.masterPty;

    await disconnect(hostInfo);
    await new Promise((resolve)=>{
      setTimeout(resolve, 2000);
    });
    const alive = isAlive(pid);
    //do not let a left shell keep mocha running
    if (alive) {
      process.kill(pid, "SIGKILL");
    }

    expect(hostInfo.masterPty).to.not.be.ok;
    expect(alive, "the shell should have exited").to.be.false;
  });
});
