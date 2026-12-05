//setup test framework
import { expect } from "chai";

//testee
import { makeSshError, makeMasterCommand, extractSshOutput } from "../../lib/sshError.js";

describe("test sshError", ()=>{
  const hostInfo = { host: "example", user: "foo", port: 2222 };

  describe("#makeSshError", ()=>{
    const cases = [
      ["ssh: connect to host example port 2222: Connection refused\r\n", "CONNECTION_REFUSED", "ssh: connect to host example port 2222: Connection refused"],
      ["ssh: connect to host example port 22: No route to host\r\n", "HOST_UNREACHABLE", "ssh: connect to host example port 22: No route to host"],
      ["ssh: connect to host example port 22: Network is unreachable\r\n", "HOST_UNREACHABLE", "ssh: connect to host example port 22: Network is unreachable"],
      ["ssh: Could not resolve hostname example: Name or service not known\r\n", "HOST_NOT_FOUND", "Could not resolve hostname"],
      ["ssh: connect to host example port 22: Connection timed out\r\n", "CONNECT_TIMEOUT", "Operation timed out"],
      ["ssh: connect to host example port 22: Operation timed out\r\n", "CONNECT_TIMEOUT", "Operation timed out"],
      ["foo@example: Permission denied (publickey,password).\r\n", "AUTH_FAILED", "Permission denied"],
      ["Bad port '-1'\r\n", "BAD_PORT", "Bad port"],
      ["No ED25519 host key is known for example and you have requested strict checking.\r\nHost key verification failed.\r\n", "HOSTKEY_FAILED", "Host key verification failed"],
      ["muxserver_listen: link mux listener /a => /b: Bad file descriptor\r\n", "CONTROL_SOCKET_FAILED", "Control socket creation failed"],
      ["command-line: line 0: Bad configuration option: nosuchoption\r\n", "SSH_FAILED", "command-line: line 0: Bad configuration option: nosuchoption"]
    ];
    for (const [output, code, message] of cases) {
      it(`should make an error of ${code} from "${output.split("\r\n")[0]}"`, ()=>{
        const err = makeSshError(output, hostInfo);

        expect(err).to.be.an("error");
        expect(err.code).to.equal(code);
        expect(err.message).to.equal(message);
        expect(err).to.include({ host: "example", user: "foo", port: 2222, output });
      });
    }
    it("should not take any message with 'Operation' for a time out", ()=>{
      expect(makeSshError("socket: Operation not permitted\r\n", hostInfo).code).to.equal("SSH_FAILED");
    });
    it("should not take a left control socket for a refused connection", ()=>{
      const output = "Control socket connect(/tmp/scw-x): Connection refused\r\nfoo@example: Permission denied (password).\r\n";

      expect(makeSshError(output, hostInfo).code).to.equal("AUTH_FAILED");
    });
    it("should use the last line without terminal control sequences as the message", ()=>{
      const err = makeSshError("some warning\r\n\u001b[?2004lsomething went wrong\r\n\r\n", hostInfo);

      expect(err.message).to.equal("something went wrong");
    });
    it("should have a message even if ssh said nothing", ()=>{
      const err = makeSshError("", hostInfo);

      expect(err.code).to.equal("SSH_FAILED");
      expect(err.message).to.equal("ssh connection failed");
    });
    it("should keep only the tail of a long output", ()=>{
      const output = `${"x".repeat(10000)}\r\nssh: connect to host example port 2222: Connection refused\r\n`;
      const err = makeSshError(output, hostInfo);

      expect(err.output.length).to.equal(4096);
      expect(output.endsWith(err.output)).to.be.true;
      expect(err.code).to.equal("CONNECTION_REFUSED");
    });
  });
  describe("#makeMasterCommand", ()=>{
    const { line, okMark, failMark } = makeMasterCommand("ssh", ["example", "-l", "foo"], "OK-WORDS", "NG-WORDS");

    it("should let the remote host echo a mark, and the shell print another one only if ssh fails", ()=>{
      expect(line).to.equal("ssh example -l foo echo SCWOK\"\"-OK-WORDS || echo SCWFAIL\"\"-NG-WORDS\n");
      expect(okMark).to.equal("SCWOK-OK-WORDS");
      expect(failMark).to.equal("SCWFAIL-NG-WORDS");
    });
    //the echoed line arrives in pieces, which must never be taken for the result
    it("should not contain either mark in the line which the terminal echoes back", ()=>{
      expect(line).not.to.include(okMark);
      expect(line).not.to.include(failMark);
    });
  });
  describe("#extractSshOutput", ()=>{
    const { line, failMark } = makeMasterCommand("ssh", ["example"], "OK-WORDS", "NG-WORDS");

    it("should leave only what ssh said between the echoed command line and the mark", ()=>{
      const output = `prompt$ ${line.trimEnd()}\r\nssh: oops\r\n${failMark}\r\nprompt$ `;

      expect(extractSshOutput(output, failMark)).to.equal("ssh: oops\r\n");
    });
    it("should return the whole output if neither is found", ()=>{
      expect(extractSshOutput("ssh: oops\r\n", failMark)).to.equal("ssh: oops\r\n");
    });
  });
});
