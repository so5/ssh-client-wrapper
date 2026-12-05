//setup test framework
import { expect } from "chai";

//testee
import { canConnect } from "../../lib/sshExec.js";
import { useFakeSsh } from "../testUtil/fakeSsh.js";

//the terminal echoes back the command line which is typed into the shell of the master pty, and
//the echo may arrive in two pieces, the second one starting with what the remote host is told to echo.
describe("test a piece of the echoed command line of the master pty (with a fake ssh)", function () {
  this.timeout(20000);
  const fake = useFakeSsh();

  it("should not be taken for a successful login", async ()=>{
    await fake.write([
      "case \"$*\" in",
      "  *-Ocheck*) exit 255;;",
      "esac",
      "for last; do :; done",
      "sleep 0.1",
      //print the last argument as it stands in the typed line, followed by the rest of the line
      "printf '%s || echo something\\n' \"$(printf '%s' \"$last\" | sed 's/^SCWOK-/SCWOK\"\"-/')\"",
      "sleep 0.3",
      "echo 'foo@example: Permission denied (publickey).'",
      "exit 255"
    ]);
    let err = null;
    try {
      await canConnect({ host: "example", user: "foo", masterPty: null, useControlMaster: true, ControlPersistDir: fake.dir }, 10);
    } catch (e) {
      err = e;
    }

    expect(err, "the login has failed").to.be.an("error");
    expect(err.code).to.equal("AUTH_FAILED");
  });
});
