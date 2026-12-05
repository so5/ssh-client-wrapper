import { stripTerminalSequences } from "./util.js";

const MAX_OUTPUT = 4096;
const FAIL_PREFIX = "SCWFAIL";

//messages of ssh after which there is nothing to wait for. The first match wins.
const knownFailures = [
  { re: /Permission denied \(/, code: "AUTH_FAILED", message: "Permission denied", fatal: true },
  { re: /Could not resolve hostname/, code: "HOST_NOT_FOUND", message: "Could not resolve hostname", fatal: true },
  { re: /Bad port/, code: "BAD_PORT", message: "Bad port", fatal: true },
  { re: /(?:Operation|Connection) timed out/, code: "CONNECT_TIMEOUT", message: "Operation timed out", fatal: true },
  { re: /muxserver_listen: link mux listener .* Bad file descriptor/, code: "CONTROL_SOCKET_FAILED", message: "Control socket creation failed", fatal: true },
  { re: /ssh: connect to host .*: Connection refused/, code: "CONNECTION_REFUSED" },
  { re: /ssh: connect to host .*: (?:No route to host|Network is unreachable)/, code: "HOST_UNREACHABLE" },
  { re: /Host key verification failed/, code: "HOSTKEY_FAILED", message: "Host key verification failed" }
];

/**
 * check if the output of ssh tells that the connection can not be made any more
 * @param {string} output - output of ssh
 * @returns {boolean} - true if ssh has failed
 */
export const isFatalOutput = (output)=>{
  return knownFailures.some((e)=>{
    return e.fatal && e.re.test(output);
  });
};

/**
 * make an error object which tells why ssh failed
 * @param {string} output - output of ssh
 * @param {object} hostInfo - hostinfo object
 * @returns {Error} - error with code, host, user, port and output (the tail of the output of ssh)
 */
export const makeSshError = (output, hostInfo)=>{
  const lines = stripTerminalSequences(output).split(/[\r\n]+/)
    .map((e)=>{
      return e.trim();
    })
    .filter(Boolean);
  const text = lines.join("\n");
  const known = knownFailures.find((e)=>{
    return e.re.test(text);
  });
  const matched = known && lines.find((e)=>{
    return known.re.test(e);
  });
  const err = new Error(known?.message ?? matched ?? lines.at(-1) ?? "ssh connection failed");
  err.code = known?.code ?? "SSH_FAILED";
  err.host = hostInfo.host;
  err.user = hostInfo.user;
  err.port = hostInfo.port;
  err.output = output.slice(-MAX_OUTPUT);
  return err;
};

/**
 * make the command line which is typed into the shell of the master pty
 * the shell prints the mark only if ssh fails. The mark is written with "" in it,
 * so that the line which the terminal echoes back does not contain the mark itself.
 * "||" is understood by sh, bash, zsh, fish and csh.
 * @param {string} cmd - ssh command
 * @param {Array} args - arguments of ssh
 * @param {string} words - string which the remote host echoes if the login succeeds
 * @param {string} failId - string which makes the mark unique. It must differ from words
 * @returns {object} - { line: command line, failMark: string which is printed if ssh fails }
 */
export const makeMasterCommand = (cmd, args, words, failId)=>{
  return {
    line: `${cmd} ${args.join(" ")} echo ${words} || echo ${FAIL_PREFIX}""-${failId}\n`,
    failMark: `${FAIL_PREFIX}-${failId}`
  };
};

/**
 * cut the output of ssh out of the output of the master pty
 * @param {string} output - output of the master pty
 * @param {string} failMark - failMark returned by makeMasterCommand
 * @returns {string} - output without the echoed command line, the mark and what follows it
 */
export const extractSshOutput = (output, failMark)=>{
  const end = output.indexOf(failMark);
  const head = end < 0 ? output : output.slice(0, end);
  const typed = failMark.replace(FAIL_PREFIX, `${FAIL_PREFIX}""`);
  const start = head.lastIndexOf(typed);
  return start < 0 ? head : head.slice(start + typed.length).replace(/^\r*\n/, "");
};
