//setup test framework
import { expect } from "chai";

//testee
import { canConnect } from "../../lib/sshExec.js";
import { useFakeSsh } from "../testUtil/fakeSsh.js";

describe("test the error of a failed connection (with a fake ssh)", ()=>{
  const fake = useFakeSsh();
  const getError = async (hostInfo)=>{
    try {
      await canConnect(hostInfo, 10);
    } catch (e) {
      return e;
    }
    return null;
  };

  //some versions of ssh print this line, which fork() treats in its own way
  it("should tell the cause of kex_exchange_identification without master connection", async ()=>{
    await fake.write(["echo 'kex_exchange_identification: Connection closed by remote host'", "exit 255"]);
    const err = await getError({ host: "example", user: "foo", useControlMaster: false });

    expect(err).to.be.an("error");
    expect(err.message).to.equal("kex_exchange_identification");
    expect(err.code).to.equal("SSH_FAILED");
    expect(err.retryable).to.be.true;
    expect(err.host).to.equal("example");
    expect(err.output).to.match(/kex_exchange_identification/);
  });
});
