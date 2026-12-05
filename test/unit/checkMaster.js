import path from "node:path";
import os from "node:os";
import fs from "node:fs/promises";

//setup test framework
import { expect } from "chai";

//testee
import { disconnect } from "../../lib/sshExec.js";

describe("test the check of the master connection (with a fake ssh)", ()=>{
  let dir;
  let orgPath;
  //the fake ssh records its arguments, one call per line. -Ocheck prints and exits as given.
  const fakeSsh = async (checkOutput, checkStatus)=>{
    const script = [
      "#!/bin/sh",
      `echo "$*" >> '${path.join(dir, "calls")}'`,
      "case \"$*\" in",
      `  *-Ocheck*) echo '${checkOutput}'; exit ${checkStatus};;`,
      "esac",
      "exit 0",
      ""
    ].join("\n");
    await fs.writeFile(path.join(dir, "ssh"), script, { mode: 0o755 });
  };
  const calls = async ()=>{
    return (await fs.readFile(path.join(dir, "calls"), "utf8")).trim().split("\n");
  };
  const operations = async ()=>{
    return (await calls()).map((e)=>{
      return /-O(\w+)/.exec(e)?.[1];
    });
  };
  //a new object for each test, disconnect() changes it
  const makeHostInfo = ()=>{
    return { host: "example", user: "foo", masterPty: null, ControlPersistDir: dir };
  };

  before(function () {
    //a shell script can not take the place of ssh.exe
    if (process.platform === "win32") {
      this.skip();
    }
  });
  beforeEach(async ()=>{
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "scw-fake-"));
    orgPath = process.env.PATH;
    process.env.PATH = `${dir}${path.delimiter}${orgPath}`;
  });
  afterEach(async ()=>{
    process.env.PATH = orgPath;
    await fs.rm(dir, { recursive: true, force: true });
  });
  it("should take the master for running only if -Ocheck succeeds", async ()=>{
    await fakeSsh("Master running (pid=1)", 0);

    await disconnect(makeHostInfo());

    expect(await operations()).to.deep.equal(["check", "exit"]);
  });
  const failures = [
    "Control socket connect(/tmp/x): No such file or directory",
    "Control socket connect(/tmp/x): Connection refused",
    "Control socket connect(/tmp/x): Permission denied",
    "/home/foo/.ssh/config: terminating, 1 bad configuration options",
    "something which nobody has seen yet"
  ];
  for (const output of failures) {
    it(`should not take the master for running if -Ocheck fails with "${output}"`, async ()=>{
      await fakeSsh(output, 255);

      await disconnect(makeHostInfo());

      expect(await operations()).to.deep.equal(["check"]);
    });
  }
  it("should throw if -Ocheck ends with another exit code", async ()=>{
    await fakeSsh("unexpected", 1);
    let err = null;
    try {
      await disconnect(makeHostInfo());
    } catch (e) {
      err = e;
    }

    expect(err).to.be.an("error");
    expect(err.rt).to.equal(1);
  });
  //after a word in sshOpt which is not an option, ssh takes the rest as the remote command
  it("should put -Ocheck and -Oexit before the host name and the options of the user", async ()=>{
    await fakeSsh("Master running (pid=1)", 0);

    await disconnect({ ...makeHostInfo(), sshOpt: ["someword"] });

    const [check, exit] = await calls();
    expect(check).to.match(/^-Ocheck example .*someword/);
    expect(exit).to.match(/^-Oexit example .*someword/);
  });
});
