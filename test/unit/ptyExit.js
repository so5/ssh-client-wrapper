import path from "node:path";
import fs from "node:fs/promises";

//setup test framework
import { expect } from "chai";

//testee
import { connect, disconnect } from "../../lib/sshExec.js";
import { useFakeSsh } from "../testUtil/fakeSsh.js";

describe("test the login on a master pty which exits or is shared (with a fake ssh)", function () {
  this.timeout(20000);
  const fake = useFakeSsh();
  let hostInfo;

  const sleep = (ms)=>{
    return new Promise((resolve)=>{
      setTimeout(resolve, ms);
    });
  };
  //each login of the fake ssh is counted. -Ocheck always tells that there is no master
  const fakeSsh = (lines)=>{
    return fake.write([
      "case \"$*\" in",
      "  *-Ocheck*) exit 255;;",
      "esac",
      "for last; do :; done",
      `echo $$ >> '${path.join(fake.dir, "logins")}'`,
      ...lines
    ]);
  };
  const logins = async ()=>{
    const text = await fs.readFile(path.join(fake.dir, "logins"), "utf8");
    return text.trim()
      .split("\n")
      .map(Number);
  };
  const succeed = ["sleep 0.5", "echo \"$last\"", "exit 0"];
  const refuse = ["sleep 0.5", "echo 'foo@example: Permission denied (publickey).'", "exit 255"];
  const settle = (p)=>{
    return p.then(()=>{
      return "resolved";
    }, (e)=>{
      return e.code;
    });
  };

  beforeEach(()=>{
    hostInfo = { host: "example", user: "foo", masterPty: null, useControlMaster: true, ControlPersistDir: fake.dir };
  });
  afterEach(()=>{
    hostInfo.masterPty?.kill("SIGKILL");
  });
  it("should not take the exit of the shell for a successful login", async ()=>{
    await fakeSsh(["sleep 0.2", "kill -9 $PPID", "exit 0"]);

    expect(await settle(connect(hostInfo, 10))).to.equal("PTY_EXITED");
    expect(hostInfo.masterPty).to.not.be.ok;
  });
  it("should reject the connection which is being made if disconnect() is called", async ()=>{
    await fakeSsh(["exec sleep 5"]);
    const result = settle(connect(hostInfo, 10));
    await sleep(500);

    await disconnect(hostInfo);
    const rt = await result;
    //the fake ssh does not die with the shell
    for (const pid of await logins()) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        //already gone
      }
    }

    expect(rt).to.equal("PTY_EXITED");
  });
  it("should log in only once for calls made at the same time", async ()=>{
    await fakeSsh(succeed);

    const results = await Promise.all([settle(connect(hostInfo, 10)), settle(connect(hostInfo, 10)), settle(connect(hostInfo, 10))]);
    const count = (await logins()).length;
    await disconnect(hostInfo);

    expect(results).to.deep.equal(["resolved", "resolved", "resolved"]);
    expect(count).to.equal(1);
  });
  it("should reject all of the calls made at the same time if the login fails", async ()=>{
    await fakeSsh(refuse);

    const results = await Promise.all([settle(connect(hostInfo, 10)), settle(connect(hostInfo, 10))]);

    expect(results).to.deep.equal(["AUTH_FAILED", "AUTH_FAILED"]);
    expect((await logins()).length).to.equal(1);
  });
  it("should try to log in again after a failed login", async ()=>{
    await fakeSsh(refuse);

    await settle(connect(hostInfo, 10));
    const second = await settle(connect(hostInfo, 10));

    expect(second).to.equal("AUTH_FAILED");
    expect((await logins()).length).to.equal(2);
  });
});
