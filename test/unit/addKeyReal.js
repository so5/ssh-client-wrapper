import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

//setup test framework
import * as chai from "chai";
import { expect } from "chai";
import sinon from "sinon";
import sinonChai from "sinon-chai";
chai.use(sinonChai);

//testee
import { addKey, probeAgent } from "../../lib/agent.js";

const run = promisify(execFile);

//the prompts are those of the real ssh-add. The agent of Windows is a service which the test must not change
describe("test addKey() with the real ssh-add", function () {
  this.timeout(20000);
  let dir;
  let sock;
  let agentPid;
  let keyNumber = 0;

  before(async function () {
    if (process.platform === "win32") {
      this.skip();
    }
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "scw-key-"));
    sock = path.join(dir, "a.sock");
    const { stdout } = await run("ssh-agent", ["-s", "-a", sock]);
    agentPid = Number(/SSH_AGENT_PID=(\d+)/.exec(stdout)[1]);
  });
  after(async ()=>{
    if (agentPid) {
      process.kill(agentPid);
    }
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  /**
   * make a new private key which is protected by the passphrase "secretpw"
   * @param {string} comment - comment of the key
   * @returns {Promise<string>} - path of the private key
   */
  async function makeKey(comment) {
    keyNumber += 1;
    const keyFile = path.join(dir, `id${keyNumber}`);
    await run("ssh-keygen", ["-q", "-t", "ed25519", "-N", "secretpw", "-C", comment, "-f", keyFile]);
    return keyFile;
  }

  for (const comment of ["", "a comment"]) {
    it(`should add an encrypted key (comment: "${comment}")`, async ()=>{
      const passphrase = sinon.stub().resolves("secretpw");
      await addKey(sock, await makeKey(comment), passphrase, 60);
      expect(passphrase).to.be.calledOnce;
      expect(await probeAgent(sock)).to.equal(0);
    });
  }
  it("should ask again after a wrong passphrase", async ()=>{
    const passphrase = sinon.stub().resolves("secretpw");
    passphrase.onFirstCall().resolves("wrong");
    await addKey(sock, await makeKey("retry"), passphrase, 60);
    expect(passphrase).to.be.calledTwice;
  });
  it("should reject with BAD_PASSPHRASE if the passphrase is never right", async ()=>{
    const passphrase = sinon.stub().resolves("wrong");
    const e = await addKey(sock, await makeKey("bad"), passphrase, 60).catch((err)=>{
      return err;
    });
    expect(e.code).to.equal("BAD_PASSPHRASE");
    expect(passphrase).to.be.calledThrice;
  });
});
