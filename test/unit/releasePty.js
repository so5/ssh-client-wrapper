//setup test framework
import { expect } from "chai";

//testee
import { releasePty } from "../../lib/util.js";

describe("releasePty", ()=>{
  const makePty = ()=>{
    const inSocket = {
      destroyed: false,
      destroy() {
        this.destroyed = true;
      }
    };
    const conout = {
      disposed: 0,
      dispose() {
        this.disposed++;
      }
    };
    return { inSocket, conout, pty: { _agent: { _inSocket: inSocket, _conoutSocketWorker: conout } } };
  };
  it("should destroy the input pipe and dispose the output worker on win32", ()=>{
    const { inSocket, conout, pty } = makePty();

    releasePty(pty, "win32");

    expect(inSocket.destroyed).to.be.true;
    expect(conout.disposed).to.equal(1);
  });
  it("should do nothing on other platforms", ()=>{
    const { inSocket, conout, pty } = makePty();

    releasePty(pty, "linux");
    releasePty(pty, "darwin");

    expect(inSocket.destroyed).to.be.false;
    expect(conout.disposed).to.equal(0);
  });
  it("should dispose the output worker even if the input pipe has gone", ()=>{
    const { inSocket, conout, pty } = makePty();
    inSocket.destroyed = true;

    releasePty(pty, "win32");

    expect(conout.disposed).to.equal(1);
  });
  it("should not destroy twice", ()=>{
    const { inSocket, pty } = makePty();
    let count = 0;
    inSocket.destroy = ()=>{
      count++;
      inSocket.destroyed = true;
    };

    releasePty(pty, "win32");
    releasePty(pty, "win32");

    expect(count).to.equal(1);
  });
  it("should not throw if node-pty has no such field", ()=>{
    expect(()=>{
      releasePty({}, "win32");
      releasePty({ _agent: {} }, "win32");
      releasePty({ _agent: { _conoutSocketWorker: {} } }, "win32");
      releasePty(null, "win32");
      releasePty(undefined, "win32");
    }).not.to.throw();
  });
});
