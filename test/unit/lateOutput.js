//setup test framework
import { expect } from "chai";

//testee
import { connect, disconnect } from "../../lib/sshExec.js";
import { useFakeSsh } from "../testUtil/fakeSsh.js";

//the output of a master pty may arrive after hostInfo.masterPty has been released or replaced.
//Nothing which belongs to that pty may reach another one.
describe("test the master pty which is not the current one of hostInfo (with a fake ssh)", function () {
  this.timeout(20000);
  const fake = useFakeSsh();
  let unhandled;
  const onUnhandled = (e)=>{
    unhandled.push(e);
  };
  const sleep = (ms)=>{
    return new Promise((resolve)=>{
      setTimeout(resolve, ms);
    });
  };
  const makeHostInfo = ()=>{
    return { host: "example", user: "foo", password: "secret", masterPty: null, useControlMaster: true, ControlPersistDir: fake.dir };
  };
  //stands for the pty of another connection
  const makeOtherPty = ()=>{
    const other = {
      written: [],
      killed: false,
      write(data) {
        other.written.push(data);
      },
      kill() {
        other.killed = true;
      }
    };
    return other;
  };
  const fakeSsh = (lines)=>{
    return fake.write([
      "case \"$*\" in",
      "  *-Ocheck*) exit 255;;",
      "esac",
      "for last; do :; done",
      ...lines
    ]);
  };
  //the login succeeds, and a password prompt shows up on the same pty afterwards
  const promptAfterLogin = ["sleep 0.1", "echo \"$last\"", "(sleep 0.5; echo 'password:') &", "exit 0"];

  beforeEach(()=>{
    unhandled = [];
    process.on("unhandledRejection", onUnhandled);
  });
  afterEach(()=>{
    process.removeListener("unhandledRejection", onUnhandled);
  });
  it("should not type the password into another pty", async ()=>{
    await fakeSsh(promptAfterLogin);
    const hostInfo = makeHostInfo();
    await connect(hostInfo, 10);
    const own = hostInfo.masterPty;
    const other = makeOtherPty();
    hostInfo.masterPty = other;

    await sleep(1500);
    hostInfo.masterPty = own;
    await disconnect(hostInfo);

    expect(other.written).to.deep.equal([]);
  });
  it("should ignore the output which arrives after the pty has been released", async ()=>{
    await fakeSsh(promptAfterLogin);
    const hostInfo = makeHostInfo();
    await connect(hostInfo, 10);
    const own = hostInfo.masterPty;
    hostInfo.masterPty = null;

    await sleep(1500);
    hostInfo.masterPty = own;
    await disconnect(hostInfo);

    expect(unhandled.map(String)).to.deep.equal([]);
  });
  it("should not kill another pty when the connection fails", async ()=>{
    await fakeSsh(["sleep 1", "echo 'foo@example: Permission denied (publickey).'", "exit 255"]);
    const hostInfo = makeHostInfo();
    const result = connect(hostInfo, 10).then(()=>{
      return null;
    }, (e)=>{
      return e;
    });
    await sleep(500);
    const own = hostInfo.masterPty;
    const other = makeOtherPty();
    hostInfo.masterPty = other;
    const err = await result;
    const left = hostInfo.masterPty;
    own.kill("SIGKILL");

    expect(err?.code).to.equal("AUTH_FAILED");
    expect(other.killed).to.be.false;
    expect(left).to.equal(other);
  });
});
