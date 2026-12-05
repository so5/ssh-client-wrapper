import path from "node:path";
import os from "node:os";
import fs from "node:fs/promises";

//setup test framework
import { expect } from "chai";

//testee
import { canConnect } from "../../lib/sshExec.js";

describe("test the error of a failed connection (with a fake ssh)", ()=>{
  let dir;
  let orgPath;
  const fakeSsh = async (script)=>{
    await fs.writeFile(path.join(dir, "ssh"), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  };
  const getError = async (hostInfo)=>{
    try {
      await canConnect(hostInfo, 10);
    } catch (e) {
      return e;
    }
    return null;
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
  //some versions of ssh print this line, which fork() treats in its own way
  it("should tell the cause of kex_exchange_identification without master connection", async ()=>{
    await fakeSsh("echo 'kex_exchange_identification: Connection closed by remote host'\nexit 255");
    const err = await getError({ host: "example", user: "foo", useControlMaster: false });

    expect(err).to.be.an("error");
    expect(err.message).to.equal("kex_exchange_identification");
    expect(err.code).to.equal("SSH_FAILED");
    expect(err.retryable).to.be.true;
    expect(err.host).to.equal("example");
    expect(err.output).to.match(/kex_exchange_identification/);
  });
});
