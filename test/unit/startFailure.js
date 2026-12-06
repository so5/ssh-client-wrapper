import { expect } from "chai";
import * as chai from "chai";
import chaiAsPromised from "chai-as-promised";
chai.use(chaiAsPromised);

//testee
import { isStartFailure } from "../../lib/util.js";
import { fork } from "../../lib/fork.js";

//ConPTY output at the start of a process which printed nothing else
const conptyOnly = "\u001B[?9001h\u001B[?1004h";

describe("test isStartFailure", ()=>{
  const base = { cmd: "rsync", exitCode: 1, signal: 0, elapsedMs: 300, output: "", platform: "win32" };

  describe("what is a failure to start", ()=>{
    it("should be true if node-pty gives no exit code", ()=>{
      expect(isStartFailure({ ...base, exitCode: undefined })).to.be.true;
    });
    it("should be true for an exit code of NTSTATUS error (0xC0000142), signed or unsigned", ()=>{
      expect(isStartFailure({ ...base, exitCode: -1073741502 })).to.be.true;
      expect(isStartFailure({ ...base, exitCode: 0xC0000142 })).to.be.true;
    });
    it("should be true for exit code 1 without any output of rsync", ()=>{
      expect(isStartFailure(base)).to.be.true;
    });
    it("should ignore the control sequences of ConPTY", ()=>{
      expect(isStartFailure({ ...base, output: conptyOnly })).to.be.true;
      expect(isStartFailure({ ...base, output: `${conptyOnly}\r\n` })).to.be.true;
    });
    it("should accept the path of the executable", ()=>{
      expect(isStartFailure({ ...base, cmd: String.raw`C:\msys64\usr\bin\rsync.exe` })).to.be.true;
    });
  });

  describe("what is not", ()=>{
    it("should be false for the normal exit codes of rsync", ()=>{
      for (const exitCode of [2, 3, 12, 23, 30, 255]) {
        expect(isStartFailure({ ...base, exitCode })).to.be.false;
      }
    });
    it("should be false for exit code 1 with a message", ()=>{
      expect(isStartFailure({ ...base, output: "rsync: unrecognized option '--foo'\r\n" })).to.be.false;
      expect(isStartFailure({ ...base, output: `${conptyOnly}rsync error: syntax or usage error (code 1)\r\n` })).to.be.false;
    });
    it("should be false for exit code 1 without output of a command other than rsync (e.g. ssh host 'exit 1')", ()=>{
      expect(isStartFailure({ ...base, cmd: "ssh" })).to.be.false;
    });
    it("should be false if the process had run for a while", ()=>{
      expect(isStartFailure({ ...base, elapsedMs: 60000 })).to.be.false;
      expect(isStartFailure({ ...base, exitCode: undefined, elapsedMs: 60000 })).to.be.false;
      expect(isStartFailure({ ...base, exitCode: -1073741502, elapsedMs: 60000 })).to.be.false;
    });
    it("should be false if the process was ended by a signal", ()=>{
      expect(isStartFailure({ ...base, exitCode: undefined, signal: 15 })).to.be.false;
    });
    it("should be false for a success", ()=>{
      expect(isStartFailure({ ...base, exitCode: 0 })).to.be.false;
    });
    it("should be false on the platforms where this failure was never seen", ()=>{
      expect(isStartFailure({ ...base, platform: "linux" })).to.be.false;
      expect(isStartFailure({ ...base, platform: "darwin", exitCode: undefined })).to.be.false;
    });
  });
});

//fork() puts err.code on the failure; cmd.exe returns an exit code given to it
const describeWin32 = process.platform === "win32" ? describe : describe.skip;

describeWin32("test fork() on Windows", ()=>{
  it("should set err.code of an exit code of NTSTATUS error", async ()=>{
    const e = await fork(null, "cmd.exe", ["/c", "exit 3221225794"], 30).catch((err)=>{
      return err;
    });
    expect(e.code).to.equal("START_FAILED");
    //node-pty reports it as a signed 32 bit number (-1073741502)
    expect(e.rt >>> 0).to.equal(3221225794);
  });
  it("should not set err.code of a usual non-zero exit code", async ()=>{
    const e = await fork(null, "cmd.exe", ["/c", "exit 1"], 30).catch((err)=>{
      return err;
    });
    expect(e.rt).to.equal(1);
    expect(e.code).to.be.undefined;
  });
  it("should resolve with 0 on success", async ()=>{
    expect(await fork(null, "cmd.exe", ["/c", "exit 0"], 30)).to.equal(0);
  });
});
