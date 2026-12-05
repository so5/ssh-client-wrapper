import path from "node:path";
import os from "node:os";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";

process.on("unhandledRejection", console.dir);
Error.traceLimit = 100000;

//setup test framework
import * as chai from "chai";
import { expect } from "chai";
import sinon from "sinon";
import sinonChai from "sinon-chai";
import chaiAsPromised from "chai-as-promised";
chai.use(sinonChai);
chai.use(chaiAsPromised);

const sshout = sinon.stub();
//the output callback receives the data of the pty as it arrives, so one output may be split into several calls (on any OS)
const outputText = ()=>{
  return sshout.getCalls().map((c)=>{
    return c.args[0];
  })
.join("");
};

//testee
import { sshExec, canConnect, disconnect } from "../../lib/sshExec.js";

//test helpers
import hostInfo from "../testUtil/hostInfo.js";
import { requireTestHosts } from "./guard.js";
import { clearRemoteTestFiles, clearLocalTestFiles, nonExisting } from "../testUtil/testFiles.js";
import { send } from "../../lib/rsyncExec.js";
import { getSshOption, sshCmd } from "../../lib/util.js";
import { fork } from "../../lib/fork.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

requireTestHosts();

describe("test for ssh execution", function () {
  const rcfilePath = "/home/testuser/testrc";
  this.timeout(65000);
  beforeEach(async ()=>{
    sshout.reset();
    await clearRemoteTestFiles(hostInfo);
  });
  before(async ()=>{
    await send(hostInfo, [path.resolve(__dirname, "../testUtil/testrc")], rcfilePath, [], 0);
  });
  after(async ()=>{
    if (!process.env.TEST_KEEP_FILES) {
      await clearRemoteTestFiles(hostInfo);
      await clearLocalTestFiles();
      await sshExec(hostInfo, `rm ${rcfilePath}`);
    }
    await disconnect(hostInfo);
  });
  describe("#exec", ()=>{
    const testText = "hoge";
    it("should execute single command with stdout", async ()=>{
      const rt = await sshExec(hostInfo, `echo ${testText}`, 0, sshout);
      expect(rt).to.equal(0);
      expect(sshout).to.be.called;

      expect(outputText()).to.match(/(^|\n)hoge\r?\n/);
    });
    it("should execute single command with stderr", async ()=>{
      const rt = await sshExec(hostInfo, `echo ${testText} >&2`, 0, sshout);
      expect(rt).to.equal(0);
      expect(sshout).to.be.called;
      expect(outputText()).to.match(/(^|\n)hoge\r?\n/);
    });
    it("should execute 2 command by prependCmd ", async ()=>{
      const rt = await sshExec(hostInfo, `echo ${testText}`, 0, sshout, null, "echo foo");
      expect(rt).to.equal(0);
      expect(outputText()).to.match(new RegExp(`^foo${os.EOL}hoge${os.EOL}`));
    });
    it("should execute 2 command by hostInfo.prependCmd ", async ()=>{
      hostInfo.prependCmd = "echo foo";
      const rt = await sshExec(hostInfo, `echo ${testText}`, 0, sshout, null);
      expect(rt).to.equal(0);
      expect(outputText()).to.match(new RegExp(`^foo${os.EOL}hoge${os.EOL}`));
      delete hostInfo.prependCmd;
    });
    it("should execute 2 command by rcfile", async ()=>{
      const rt = await sshExec(hostInfo, `echo ${testText}`, 0, sshout, rcfilePath);
      expect(rt).to.equal(0);
      expect(outputText()).to.match(new RegExp(`^this is test rcfile${os.EOL}hoge${os.EOL}`));
    });
    it("should execute 2 command by hostInfo.prependCmd ", async ()=>{
      hostInfo.rcfile = rcfilePath;
      const rt = await sshExec(hostInfo, `echo ${testText}`, 0, sshout, null);
      expect(rt).to.equal(0);
      expect(outputText()).to.match(new RegExp(`^this is test rcfile${os.EOL}hoge${os.EOL}`));
      delete hostInfo.rcfile;
    });
    //please note that exec() resolves with non-zero value
    //(126 permission deny or 127 file not found)
    //but does not reject in following 2 cases
    it("should not execute command which do not have exec permission", async function () {
      //chmod ugo-x does not remove the execute permission on NTFS
      if (process.platform === "win32") {
        this.skip();
      }
      await sshExec(hostInfo, "echo echo hoge >hoge");
      await sshExec(hostInfo, "chmod ugo-x hoge");
      const rt = await sshExec(hostInfo, "./hoge");
      expect(rt).to.equal(126);
    });
    it("should resolve with 127 if command is not found", async ()=>{
      const rt = await sshExec(hostInfo, `./${nonExisting}`);
      expect(rt).to.equal(127);
    });
    it("should be rejected if timeout expired", async ()=>{
      return expect(sshExec(hostInfo, "sleep 60", 1)).to.be.rejectedWith("watchdog timer expired");
    });
  });
  describe("#canConnect", ()=>{
    let hostInfo2;
    beforeEach(async ()=>{
      await disconnect(hostInfo);
      hostInfo2 = { ...hostInfo };
      hostInfo2.masterPty = null;
    });
    afterEach(async ()=>{
      await disconnect(hostInfo2);
    });
    it("should be resolved with true", async ()=>{
      return expect(await canConnect(hostInfo2, 5)).to.be.true;
    });
    describe("authentication failure", ()=>{
      const passwordOnly = [
        "-o", "IdentitiesOnly=yes",
        "-o", "PubkeyAuthentication=no",
        "-o", "PreferredAuthentications=password"
      ];
      const getError = async (hostInfo3)=>{
        try {
          await canConnect(hostInfo3, 30);
        } catch (e) {
          return e;
        }
        return null;
      };
      beforeEach(()=>{
        delete hostInfo2.keyFile;
        hostInfo2.sshOpt = passwordOnly;
      });
      //that ssh asks only once for a fixed password is tested in getSshOption.js
      it("should be rejected with AUTH_FAILED if a fixed password is wrong", async ()=>{
        hostInfo2.password = "xxxx";
        const err = await getError(hostInfo2);

        expect(err).to.be.an("error");
        expect(err.message).to.equal("Permission denied");
        expect(err.code).to.equal("AUTH_FAILED");
        expect(err.host).to.equal(hostInfo.host);
      });
      it("should not leave the pty of the failed connection", async ()=>{
        hostInfo2.password = "xxxx";
        await getError(hostInfo2);

        expect(hostInfo2.masterPty).to.not.be.ok;
      });
      it("should ask a password function every time ssh asks", async ()=>{
        let calls = 0;
        hostInfo2.password = async ()=>{
          calls++;
          return "xxxx";
        };
        const err = await getError(hostInfo2);

        expect(err).to.be.an("error");
        expect(err.code).to.equal("AUTH_FAILED");
        expect(calls).to.be.above(1);
      });
    });
    it("should be rejected if user does not exist", async ()=>{
      hostInfo2.user = "xxxx";
      return expect(canConnect(hostInfo2, 2)).to.be.rejected;
    });
    it("should be rejected if password is wrong", async ()=>{
      hostInfo2.password = "xxxx";
      //Remove keyFile and disable all key-based auth to test password-only
      delete hostInfo2.keyFile;
      //Add SSH options to disable agent forwarding and pubkey auth
      hostInfo2.sshOpt = [
        "-o", "IdentitiesOnly=yes",
        "-o", "PubkeyAuthentication=no",
        "-o", "PreferredAuthentications=password"
      ];
      return expect(canConnect(hostInfo2, 2)).to.be.rejected;
    });
    it("should be rejected if host does not exist", async ()=>{
      hostInfo2.host = "foo.bar.example.com";
      return expect(canConnect(hostInfo2, 2)).to.be.rejectedWith(255);
    });
    it("should be rejected if host(ip address) does not exist", async ()=>{
      hostInfo2.host = "192.0.2.1";
      hostInfo2.ConnectTimeout = 8; //please note each test will be timed out in 20 seconds
      return expect(canConnect(hostInfo2, 2)).to.be.rejectedWith(255);
    });
    it("should be rejected if port number is out of range(-1)", async ()=>{
      hostInfo2.port = -1;
      return expect(canConnect(hostInfo2, 2)).to.be.rejectedWith("invalid port specified -1");
    });
    it("should be rejected if port number is out of range(65536)", async ()=>{
      hostInfo2.port = 65536;
      return expect(canConnect(hostInfo2, 2)).to.be.rejectedWith("invalid port specified 65536");
    });
  });
  describe("master connection which is gone without cleaning up", ()=>{
    //the master ssh is killed. Its control socket is left, but nobody listens on it.
    let dir;
    let hostInfo3;
    const killMaster = async (info)=>{
      let output = "";
      await fork(null, sshCmd, [...getSshOption(info), "-Ocheck"], 10, (data)=>{
        output += data;
      });
      const pid = /pid=(\d+)/.exec(output);
      expect(pid, "master ssh should be running").to.be.ok;
      process.kill(Number(pid[1]), "SIGKILL");
    };
    beforeEach(async ()=>{
      //own control socket directory so that other tests can not touch the master
      dir = await fs.mkdtemp(path.join(os.tmpdir(), "scw-"));
      hostInfo3 = { ...hostInfo, masterPty: null, ControlPersistDir: dir };
      await sshExec(hostInfo3, "true", 0);
      expect(hostInfo3.masterPty).to.be.ok;
      await killMaster(hostInfo3);
    });
    afterEach(async ()=>{
      await disconnect(hostInfo3);
      await fs.rm(dir, { recursive: true, force: true });
    });
    it("disconnect should release the pty, which keeps the process alive", async ()=>{
      await disconnect(hostInfo3);

      expect(hostInfo3.masterPty).to.not.be.ok;
    });
    it("canConnect should not take the left socket for a running master", async ()=>{
      const hostInfo4 = { ...hostInfo3, masterPty: null, password: "xxxx" };
      delete hostInfo4.keyFile;
      hostInfo4.sshOpt = ["-o", "IdentitiesOnly=yes", "-o", "PubkeyAuthentication=no", "-o", "PreferredAuthentications=password"];
      let err = null;
      try {
        await canConnect(hostInfo4, 30);
      } catch (e) {
        err = e;
      }

      expect(err).to.be.an("error");
      expect(err.code).to.equal("AUTH_FAILED");
    });
  });
  describe("a failure of ssh should be reported at once, with its cause", ()=>{
    const timeout = 60;
    const cases = [
      { title: "a closed port", override: { port: 1 }, code: "CONNECTION_REFUSED", message: /Connection refused/ },
      { title: "an unknown host key", override: { sshOpt: ["-oStrictHostKeyChecking=yes", `-oUserKnownHostsFile=${path.join(os.tmpdir(), "scw-no-such-known-hosts")}`, "-oGlobalKnownHostsFile=none"] }, code: "HOSTKEY_FAILED", message: /Host key verification failed/ },
      { title: "a connection which is closed at once", override: { sshOpt: ["-oProxyCommand=false"] }, code: "SSH_FAILED", message: /kex_exchange_identification|Connection closed|proxy|CreateProcess/i },
      { title: "a config file which does not exist", override: { sshOpt: ["-F", path.join(os.tmpdir(), "scw-no-such-config")] }, code: "SSH_FAILED", message: /Can't open user config file/i },
      { title: "an invalid option", override: { sshOpt: ["-oNoSuchOption=1"] }, code: "SSH_FAILED", message: /nosuchoption/i }
    ];
    for (const useControlMaster of [true, false]) {
      describe(`useControlMaster: ${useControlMaster}`, ()=>{
        for (const { title, override, code, message } of cases) {
          it(`canConnect should reject with ${code} for ${title}`, async function () {
            if (useControlMaster && process.platform === "win32") {
              this.skip();
            }
            this.timeout(30000);
            //own control socket directory so that a master of other tests is not used
            const dir = await fs.mkdtemp(path.join(os.tmpdir(), "scw-"));
            const h = { ...hostInfo, ...override, masterPty: null, useControlMaster, ControlPersistDir: dir };
            const start = Date.now();
            let err = null;
            try {
              await canConnect(h, timeout);
            } catch (e) {
              err = e;
            } finally {
              await fs.rm(dir, { recursive: true, force: true });
            }

            expect(err).to.be.an("error");
            expect(err.code).to.equal(code);
            expect(err.message).to.match(message);
            expect(err.output).to.match(message);
            expect(err.host).to.equal(hostInfo.host);
            expect(Date.now() - start).to.be.below(20000);
            expect(h.masterPty).to.not.be.ok;
          });
        }
      });
    }
  });
  describe("without master connection (useControlMaster: false)", ()=>{
    let h;
    beforeEach(()=>{
      h = { ...hostInfo, masterPty: null, useControlMaster: false };
    });
    afterEach(async ()=>{
      await disconnect(h);
    });
    it("should execute a command and leave no master pty", async ()=>{
      const rt = await sshExec(h, "echo hoge", 0, sshout);

      expect(rt).to.equal(0);
      expect(outputText()).to.match(/(^|\n)hoge\r?\n/);
      expect(h.masterPty).to.not.be.ok;
    });
    it("should execute several commands", async ()=>{
      expect(await sshExec(h, "true", 0)).to.equal(0);
      expect(await sshExec(h, "false", 0)).to.equal(1);
    });
    it("should not leave a control socket", async ()=>{
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), "scw-"));
      try {
        await sshExec({ ...h, ControlPersistDir: dir }, "true", 0);

        expect(await fs.readdir(dir)).to.have.lengthOf(0);
      } finally {
        await fs.rm(dir, { recursive: true, force: true });
      }
    });
    it("canConnect should resolve true", async ()=>{
      expect(await canConnect(h, 30)).to.be.true;
    });
    it("canConnect should log in again even if the host has been verified before", async ()=>{
      const h2 = { ...h, password: "xxxx", _connectionVerified: true };
      delete h2.keyFile;
      h2.sshOpt = ["-o", "IdentitiesOnly=yes", "-o", "PubkeyAuthentication=no", "-o", "PreferredAuthentications=password"];
      let err = null;
      try {
        await canConnect(h2, 30);
      } catch (e) {
        err = e;
      }

      expect(err).to.be.an("error");
      expect(err.code).to.equal("AUTH_FAILED");
    });
    it("canConnect should reject with AUTH_FAILED for a wrong password", async ()=>{
      const h2 = { ...h, password: "xxxx" };
      delete h2.keyFile;
      h2.sshOpt = ["-o", "IdentitiesOnly=yes", "-o", "PubkeyAuthentication=no", "-o", "PreferredAuthentications=password"];
      let err = null;
      try {
        await canConnect(h2, 30);
      } catch (e) {
        err = e;
      }

      expect(err).to.be.an("error");
      expect(err.code).to.equal("AUTH_FAILED");
    });
  });
  describe("#ssh-agent authentication", ()=>{
    let h;
    before(function () {
      if (!hostInfo.keyFile) {
        this.skip();
      }
    });
    beforeEach(async ()=>{
      await disconnect(hostInfo);
      h = { ...hostInfo, masterPty: null };
      delete h.managedAgentSock;
      delete h._agentEnsuredAt;
    });
    afterEach(async ()=>{
      await disconnect(h);
    });
    it("should load the key into an agent and route ssh through it", async ()=>{
      const rt = await sshExec(h, "echo agent-ok", 0, sshout);
      expect(rt).to.equal(0);
      if (process.platform !== "win32") {
        //on Windows the default agent (named pipe) is used, so there is no socket path
        expect(h.managedAgentSock).to.be.a("string").and.not.equal("");
      }
    });
    it("should not touch the agent when useAgent is false", async ()=>{
      h.useAgent = false;
      const rt = await sshExec(h, "echo legacy-ok", 0, sshout);
      expect(rt).to.equal(0);
      expect(h).to.not.have.property("managedAgentSock");
    });
    it("should consume the passphrase only once across a master reset", async function () {
      if (!process.env.TEST_PH) {
        this.skip();
      }
      const phSpy = sinon.spy(()=>{
        return Promise.resolve(process.env.TEST_PH);
      });
      h.passphrase = phSpy;
      h.ControlPersist = 1;
      await sshExec(h, "echo one", 0, sshout);
      await disconnect(h);
      await sshExec(h, "echo two", 0, sshout);
      expect(phSpy.callCount).to.equal(1);
    });
  });
});
