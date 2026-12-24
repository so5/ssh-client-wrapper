import fs from "node:fs/promises";
import path from "node:path";

//setup test framework
import { expect } from "chai";

//testee
import { recv } from "../../lib/rsyncExec.js";
import { useFakeSsh } from "../testUtil/fakeSsh.js";

describe("test the version check of a slow rsync (with a fake rsync)", function () {
  this.timeout(20000);
  //the directory is put at the head of PATH, so a fake rsync can be placed next to the fake ssh
  const fake = useFakeSsh();

  it("should not fail even if rsync --version takes more than 3 sec", async ()=>{
    await fake.write(["exit 0"]);
    await fs.writeFile(path.join(fake.dir, "rsync"), [
      "#!/bin/sh",
      "if [ \"$1\" = --version ]; then",
      "  sleep 4",
      "  echo 'rsync  version 3.4.1  protocol version 32'",
      "fi",
      "exit 0",
      ""
    ].join("\n"), { mode: 0o755 });
    const hostInfo = { host: "example", user: "foo", masterPty: null, useControlMaster: false, noStrictHostKeyChecking: true };
    await recv(hostInfo, ["foo"], fake.dir, [], 60);
    expect(hostInfo.rsyncVersion).to.deep.equal({ major: 3, minor: 4, patch: 1 });
  });
});
