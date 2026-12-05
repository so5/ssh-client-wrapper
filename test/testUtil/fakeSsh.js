import path from "node:path";
import os from "node:os";
import fs from "node:fs/promises";

/**
 * put a shell script in place of ssh for each test of the surrounding describe block.
 * The tests are skipped on Windows, where a shell script can not take the place of ssh.exe.
 * @returns {object} - dir: directory of the fake ssh, write(lines): set the content of the script
 */
export function useFakeSsh() {
  let orgPath;
  const fake = {
    dir: null,
    write(lines) {
      return fs.writeFile(path.join(fake.dir, "ssh"), ["#!/bin/sh", ...lines, ""].join("\n"), { mode: 0o755 });
    }
  };
  before(function () {
    if (process.platform === "win32") {
      this.skip();
    }
  });
  beforeEach(async ()=>{
    fake.dir = await fs.mkdtemp(path.join(os.tmpdir(), "scw-fake-"));
    orgPath = process.env.PATH;
    process.env.PATH = `${fake.dir}${path.delimiter}${orgPath}`;
  });
  afterEach(async ()=>{
    process.env.PATH = orgPath;
    await fs.rm(fake.dir, { recursive: true, force: true });
  });
  return fake;
}
