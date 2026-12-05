import path from "node:path";
import fs from "node:fs/promises";

//setup test framework
import { expect } from "chai";

//testee
import { canConnect } from "../../lib/sshExec.js";
import { useFakeSsh } from "../testUtil/fakeSsh.js";

describe("test the shell of the master pty of a failed connection (with a fake ssh)", function () {
  this.timeout(20000);
  const fake = useFakeSsh();
  const rcVariables = ["HOME", "ENV", "ZDOTDIR"];
  let orgEnv;
  let shellPid;
  let sshPid;
  const readPid = async (name)=>{
    return Number(await fs.readFile(path.join(fake.dir, name), "utf8").catch(()=>{
      return 0;
    }));
  };

  const isAlive = (pid)=>{
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  const waitExit = async (pid)=>{
    for (let i = 0; i < 40 && isAlive(pid); i++) {
      await new Promise((resolve)=>{
        setTimeout(resolve, 50);
      });
    }
    return !isAlive(pid);
  };
  //the fake ssh tells the pid of the shell which started it, and fails as given
  const fakeSsh = (lines)=>{
    return fake.write([
      "case \"$*\" in",
      "  *-Ocheck*) exit 255;;",
      "esac",
      `echo $PPID > '${path.join(fake.dir, "shell.pid")}'`,
      ...lines
    ]);
  };
  const getError = async (timeout)=>{
    try {
      await canConnect({ host: "example", user: "foo", masterPty: null, useControlMaster: true, ControlPersistDir: fake.dir }, timeout);
    } catch (e) {
      return e;
    } finally {
      //read here, the directory of the fake ssh is removed before the afterEach hook below runs
      shellPid = await readPid("shell.pid");
      sshPid = await readPid("ssh.pid");
    }
    return null;
  };

  beforeEach(async ()=>{
    //a shell which does not die of SIGHUP. A real one sometimes survives the SIGHUP of kill(), too
    const rc = "trap '' HUP\n";
    await Promise.all([".bashrc", ".shrc", ".zshrc"].map((e)=>{
      return fs.writeFile(path.join(fake.dir, e), rc);
    }));
    orgEnv = rcVariables.map((e)=>{
      return [e, process.env[e]];
    });
    Object.assign(process.env, { HOME: fake.dir, ENV: path.join(fake.dir, ".shrc"), ZDOTDIR: fake.dir });
    shellPid = null;
    sshPid = null;
  });
  afterEach(()=>{
    for (const [name, value] of orgEnv) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
    //do not leave processes behind. The fake ssh ignores SIGHUP as the shell does, which the real one does not
    for (const pid of [shellPid, sshPid]) {
      if (pid && isAlive(pid)) {
        process.kill(pid, "SIGKILL");
      }
    }
  });
  it("should end the shell after ssh has failed", async ()=>{
    await fakeSsh(["echo 'foo@example: Permission denied (publickey).'", "exit 255"]);

    const err = await getError(10);

    expect(err?.code).to.equal("AUTH_FAILED");
    expect(await waitExit(shellPid), "the shell should have exited").to.be.true;
  });
  it("should end the shell after a time out", async ()=>{
    //ssh which does not answer. It stays in the foreground of the shell
    await fakeSsh([`echo $$ > '${path.join(fake.dir, "ssh.pid")}'`, "exec sleep 30"]);

    const err = await getError(1);

    expect(err?.code).to.equal("TIMEEXPIRE");
    expect(await waitExit(shellPid), "the shell should have exited").to.be.true;
  });
});
