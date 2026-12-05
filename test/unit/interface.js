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

//testee
import SshClientWrapper from "../../lib/index.js";

const sshExec = sinon.stub();
const canConnect = sinon.stub();
const disconnect = sinon.stub();
const expectStub = sinon.stub();
const send = sinon.stub();
const recv = sinon.stub();
const remoteToRemoteCopy = sinon.stub();
const removeKey = sinon.stub();

const deps = {
  sshExec,
  canConnect,
  disconnect,
  expect: expectStub,
  send,
  recv,
  remoteToRemoteCopy,
  removeKey
};

describe("test for interface", ()=>{
  describe("disconnect", ()=>{
    it("should not resolve before the connection is closed", async ()=>{
      let closed = false;
      const slowDisconnect = async ()=>{
        await new Promise((resolve)=>{
          setTimeout(resolve, 50);
        });
        closed = true;
      };
      const ssh = new SshClientWrapper({ host: "hoge" }, { ...deps, disconnect: slowDisconnect });

      await ssh.disconnect();

      expect(closed).to.be.true;
    });
    it("should be rejected if the connection can not be closed", async ()=>{
      const failingDisconnect = async ()=>{
        throw new Error("can not close");
      };
      const ssh = new SshClientWrapper({ host: "hoge" }, { ...deps, disconnect: failingDisconnect });

      await expect(ssh.disconnect()).to.be.rejectedWith("can not close");
    });
  });
  describe("test for constructor", ()=>{
    it("should throw error when instanciate with non-empty string host", ()=>{
      expect(()=>{
        new SshClientWrapper({}, deps);
      }).to.throw("host is required");
      expect(()=>{
        new SshClientWrapper({ host: "" }, deps);
      }).to.throw("empty host is not allowed");
    });
    it("should successfully instanciate only with host prop", ()=>{
      expect(new SshClientWrapper({ host: "hoge" }, deps)).to.have.property("exec");
      expect(new SshClientWrapper({ host: "hoge" }, deps)).to.have.property("execAndGetOutput");
      expect(new SshClientWrapper({ host: "hoge" }, deps)).to.have.property("ls");
      expect(new SshClientWrapper({ host: "hoge" }, deps)).to.have.property("expect");
      expect(new SshClientWrapper({ host: "hoge" }, deps)).to.have.property("send");
      expect(new SshClientWrapper({ host: "hoge" }, deps)).to.have.property("recv");
      expect(new SshClientWrapper({ host: "hoge" }, deps)).to.have.property("remoteToRemoteCopy");
      expect(new SshClientWrapper({ host: "hoge" }, deps)).to.have.property("canConnect");
      expect(new SshClientWrapper({ host: "hoge" }, deps)).to.have.property("disconnect");
      expect(new SshClientWrapper({ host: "hoge" }, deps)).to.have.property("dispose");
    });
    it("should carry the new agent options through unchanged", ()=>{
      const ssh = new SshClientWrapper({
        host: "hoge",
        useAgent: false,
        identityAgent: "/run/agent.sock",
        agentKeyTTL: 60
      }, deps);
      expect(ssh.hostInfo).to.deep.equal({
        host: "hoge",
        ControlPersist: 180,
        maxRetry: 3,
        retryDuration: 1000,
        masterPty: null,
        rsyncVersion: null,
        useAgent: false,
        identityAgent: "/run/agent.sock",
        agentKeyTTL: 60
      });
    });
  });
  describe("test for public method", ()=>{
    let ssh;
    const hostInfoOrg = {
      host: "hoge",
      ControlPersist: 180,
      maxRetry: 3,
      retryDuration: 1000
    };
    const hostInfo = { ...hostInfoOrg, masterPty: null, rsyncVersion: null };
    beforeEach(()=>{
      ssh = new SshClientWrapper(hostInfoOrg, deps);
      sshExec.reset();
      canConnect.reset();
      disconnect.reset();
      send.reset();
      recv.reset();
      remoteToRemoteCopy.reset();
      expectStub.reset();
      removeKey.reset();
    });
    describe("test for dispose", ()=>{
      it("should only disconnect when no agent key is loaded", async ()=>{
        await ssh.dispose();
        expect(removeKey).to.not.be.called;
        expect(disconnect).to.be.calledWith(hostInfo);
      });
      it("should removeKey then disconnect when an agent key is loaded", async ()=>{
        ssh.hostInfo.managedAgentSock = "/run/scw/agent.sock";
        ssh.hostInfo.keyFile = "/home/u/.ssh/id_ed25519";
        await ssh.dispose();
        expect(removeKey).to.be.calledWith("/run/scw/agent.sock", "/home/u/.ssh/id_ed25519");
        expect(removeKey).to.be.calledBefore(disconnect);
        expect(ssh.hostInfo).to.not.have.property("managedAgentSock");
      });
    });
    describe("test for exec", ()=>{
      it("should call sshExec with cmd", ()=>{
        ssh.exec("ls");
        expect(sshExec).to.be.calledWith(hostInfo, "ls", 0, null);
      });
      it("should call sshExec with cmd and timeout", ()=>{
        ssh.exec("ls", 10);
        expect(sshExec).to.be.calledWith(hostInfo, "ls", 10, null);
      });
      it("should call sshExec with cmd, timeout and call back function", ()=>{
        const cb = ()=>{};
        ssh.exec("ls", 10, cb);
        expect(sshExec).to.be.calledWith(hostInfo, "ls", 10, cb);
      });
      it("should reject if cmd is not string (number)", ()=>{
        return expect(ssh.exec(0)).to.be.rejectedWith("cmd must be string");
      });
      it("should reject if cmd is not string (null)", ()=>{
        return expect(ssh.exec(null)).to.be.rejectedWith("cmd must be string");
      });
      it("should reject if cmd is empty string", ()=>{
        return expect(ssh.exec("")).to.be.rejectedWith("cmd must be string");
      });
    });
    describe("test for ls", ()=>{
      it("should call ls without timeout", ()=>{
        ssh.ls("hoge");
        expect(sshExec).to.be.calledWith(hostInfo, "ls  hoge", 0);
      });
      it("should call ls with option", ()=>{
        ssh.ls("hoge", ["-l", "-r", "-t"]);
        expect(sshExec).to.be.calledWith(hostInfo, "ls -l -r -t hoge", 0);
      });
      it("should call ls with option and timeout", ()=>{
        ssh.ls("hoge", ["-l", "-r", "-t"], 10);
        expect(sshExec).to.be.calledWith(hostInfo, "ls -l -r -t hoge", 10);
      });
    });
    describe("test for send", ()=>{
      it("should call send with src and dst", ()=>{
        ssh.send(["src"], "dst");
        expect(send).to.be.calledWith(hostInfo, ["src"], "dst", [], 0);
      });
      it("should call send with src, dst, and opt", ()=>{
        ssh.send(["src"], "dst", ["--dry-run", "--delete"]);
        expect(send).to.be.calledWith(hostInfo, ["src"], "dst", ["--dry-run", "--delete"], 0);
      });
      it("should call send with src, dst, opt, and timeout", ()=>{
        ssh.send(["src"], "dst", ["--dry-run", "--delete"], 10);
        expect(send).to.be.calledWith(hostInfo, ["src"], "dst", ["--dry-run", "--delete"], 10);
      });
      it("should be rejected if src is not array of string", ()=>{
        return expect(ssh.send(1)).to.be.rejectedWith("src must be array of string");
      });
      it("should be rejected if src has only empty string element", ()=>{
        return expect(ssh.send(["", ""])).to.be.rejectedWith("src must contain non-empty string");
      });
      it("should be rejected if src has only empty string element", ()=>{
        return expect(ssh.send([""])).to.be.rejectedWith("src must contain non-empty string");
      });
      it("should be called if src includes empty string ", ()=>{
        ssh.send(["src", ""], "dst");
        expect(send).to.be.calledWith(hostInfo, ["src", ""], "dst", [], 0);
      });
      it("should be rejected if dst is not string", ()=>{
        return expect(ssh.send(["src"], 0)).to.be.rejectedWith("dst must be string");
      });
      it("should be rejected if dst is empty string", ()=>{
        return expect(ssh.send(["src"], "")).to.be.rejectedWith("dst must be non-empty string");
      });
      it("should be rejected if opt is not array of string", ()=>{
        return expect(ssh.send(["src"], "dst", [null])).to.be.rejectedWith("opt must be array of string");
      });
      it("should call send with retryableExitCodes", ()=>{
        ssh.send(["src"], "dst", [], 0, [23, 24]);
        expect(send).to.be.calledWith(hostInfo, ["src"], "dst", [], 0, [23, 24], false);
      });
      it("should call send with retryableExitCodes and replaceRetryableExitCodes", ()=>{
        ssh.send(["src"], "dst", [], 0, [23], true);
        expect(send).to.be.calledWith(hostInfo, ["src"], "dst", [], 0, [23], true);
      });
      it("should be rejected if retryableExitCodes is not array of integer", ()=>{
        return expect(ssh.send(["src"], "dst", [], 0, ["23"])).to.be.rejectedWith("retryableExitCodes must be array of integer");
      });
      it("should be rejected if replaceRetryableExitCodes is not boolean", ()=>{
        return expect(ssh.send(["src"], "dst", [], 0, [23], "true")).to.be.rejectedWith("replaceRetryableExitCodes must be boolean");
      });
    });
    describe("test for recv", ()=>{
      it("should call recv with src and dst", ()=>{
        ssh.recv(["src"], "dst");
        expect(recv).to.be.calledWith(hostInfo, ["src"], "dst", [], 0);
      });
      it("should call recv with src, dst, and opt", ()=>{
        ssh.recv(["src"], "dst", ["--dry-run", "--delete"]);
        expect(recv).to.be.calledWith(hostInfo, ["src"], "dst", ["--dry-run", "--delete"], 0);
      });
      it("should call recv with src, dst, opt, and timeout", ()=>{
        ssh.recv(["src"], "dst", ["--dry-run", "--delete"], 10);
        expect(recv).to.be.calledWith(hostInfo, ["src"], "dst", ["--dry-run", "--delete"], 10);
      });
      it("should be rejected if src is not array of string", ()=>{
        return expect(ssh.recv(1)).to.be.rejectedWith("src must be array of string");
      });
      it("should be rejected if src has only empty string element", ()=>{
        return expect(ssh.recv(["", ""])).to.be.rejectedWith("src must contain non-empty string");
      });
      it("should be rejected if src has only empty string element", ()=>{
        return expect(ssh.recv([""])).to.be.rejectedWith("src must contain non-empty string");
      });
      it("should be called if src includes empty string ", ()=>{
        ssh.recv(["src", ""], "dst");
        expect(recv).to.be.calledWith(hostInfo, ["src", ""], "dst", [], 0);
      });
      it("should be rejected if dst is not string", ()=>{
        return expect(ssh.recv(["src"], 0)).to.be.rejectedWith("dst must be string");
      });
      it("should be rejected if dst is empty string", ()=>{
        return expect(ssh.recv(["src"], "")).to.be.rejectedWith("dst must be non-empty string");
      });
      it("should be rejected if opt is not array of string", ()=>{
        return expect(ssh.recv(["src"], "dst", [null])).to.be.rejectedWith("opt must be array of string");
      });
      it("should call recv with retryableExitCodes", ()=>{
        ssh.recv(["src"], "dst", [], 0, [23, 24]);
        expect(recv).to.be.calledWith(hostInfo, ["src"], "dst", [], 0, [23, 24], false);
      });
      it("should call recv with retryableExitCodes and replaceRetryableExitCodes", ()=>{
        ssh.recv(["src"], "dst", [], 0, [23], true);
        expect(recv).to.be.calledWith(hostInfo, ["src"], "dst", [], 0, [23], true);
      });
      it("should be rejected if retryableExitCodes is not array of integer", ()=>{
        return expect(ssh.recv(["src"], "dst", [], 0, ["23"])).to.be.rejectedWith("retryableExitCodes must be array of integer");
      });
      it("should be rejected if replaceRetryableExitCodes is not boolean", ()=>{
        return expect(ssh.recv(["src"], "dst", [], 0, [23], "true")).to.be.rejectedWith("replaceRetryableExitCodes must be boolean");
      });
    });
    describe("test for remoteToRemoteCopy", ()=>{
      it("should call remoteToRemoteCopy with src, dstHostInfo and dst", ()=>{
        const dstHostInfo = { host: "dst-host", user: "dst-user" };
        ssh.remoteToRemoteCopy(["src"], dstHostInfo, "dst");
        expect(remoteToRemoteCopy).to.be.calledWith(hostInfo, ["src"], dstHostInfo, "dst", [], 0);
      });
      it("should call remoteToRemoteCopy with src, dstHostInfo, dst and opt", ()=>{
        const dstHostInfo = { host: "dst-host", user: "dst-user" };
        ssh.remoteToRemoteCopy(["src"], dstHostInfo, "dst", ["--dry-run", "--delete"]);
        expect(remoteToRemoteCopy).to.be.calledWith(hostInfo, ["src"], dstHostInfo, "dst", ["--dry-run", "--delete"], 0);
      });
      it("should call remoteToRemoteCopy with src, dstHostInfo, dst, opt, and timeout", ()=>{
        const dstHostInfo = { host: "dst-host", user: "dst-user" };
        ssh.remoteToRemoteCopy(["src"], dstHostInfo, "dst", ["--dry-run", "--delete"], 10);
        expect(remoteToRemoteCopy).to.be.calledWith(hostInfo, ["src"], dstHostInfo, "dst", ["--dry-run", "--delete"], 10);
      });
      it("should be rejected if src is not array of string", ()=>{
        const dstHostInfo = { host: "dst-host" };
        return expect(ssh.remoteToRemoteCopy(1, dstHostInfo, "dst")).to.be.rejectedWith("src must be array of string");
      });
      it("should be rejected if src has only empty string element", ()=>{
        const dstHostInfo = { host: "dst-host" };
        return expect(ssh.remoteToRemoteCopy(["", ""], dstHostInfo, "dst")).to.be.rejectedWith("src must contain non-empty string");
      });
      it("should be rejected if src has only empty string element", ()=>{
        const dstHostInfo = { host: "dst-host" };
        return expect(ssh.remoteToRemoteCopy([""], dstHostInfo, "dst")).to.be.rejectedWith("src must contain non-empty string");
      });
      it("should be called if src includes empty string ", ()=>{
        const dstHostInfo = { host: "dst-host", user: "dst-user" };
        ssh.remoteToRemoteCopy(["src", ""], dstHostInfo, "dst");
        expect(remoteToRemoteCopy).to.be.calledWith(hostInfo, ["src", ""], dstHostInfo, "dst", [], 0);
      });
      it("should be rejected if dstHostInfo is not object", ()=>{
        return expect(ssh.remoteToRemoteCopy(["src"], "not-object", "dst")).to.be.rejectedWith("dstHostInfo must be object with host property");
      });
      it("should be rejected if dstHostInfo does not have host property", ()=>{
        return expect(ssh.remoteToRemoteCopy(["src"], { user: "foo" }, "dst")).to.be.rejectedWith("dstHostInfo must be object with host property");
      });
      it("should be rejected if dst is not string", ()=>{
        const dstHostInfo = { host: "dst-host" };
        return expect(ssh.remoteToRemoteCopy(["src"], dstHostInfo, 0)).to.be.rejectedWith("dst must be non-empty string");
      });
      it("should be rejected if dst is empty string", ()=>{
        const dstHostInfo = { host: "dst-host" };
        return expect(ssh.remoteToRemoteCopy(["src"], dstHostInfo, "")).to.be.rejectedWith("dst must be non-empty string");
      });
      it("should be rejected if opt is not array of string", ()=>{
        const dstHostInfo = { host: "dst-host" };
        return expect(ssh.remoteToRemoteCopy(["src"], dstHostInfo, "dst", [null])).to.be.rejectedWith("opt must be array of string");
      });
    });
  });
});
