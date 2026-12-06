import { EOL } from "os";
import fs from "fs";
import path from "path";
import Debug from "debug";
import { setTimeout as setTimeoutPromise } from "timers/promises";
import Ajv from "ajv";
import ajvKeywords from "ajv-keywords";

const debug = Debug("sshClientWrapper:debug:util");

export const sshCmd = "ssh";
export const rsyncCmd = "rsync";
export const acceptableRsyncRetrunCodes = [10, 11, 12, 13, 14];

/**
 * resolve a command name to the path of the executable file to be spawned in a pty
 * node-pty on Windows does not add an extension (.exe) to the command, and it does not find a command in the last directory of PATH.
 * @param {string} cmd - command name or path
 * @param {object} opt - options (platform, env and isFile are injectable for tests)
 * @param {string} opt.platform - platform name
 * @param {object} opt.env - environment variables
 * @param {Function} opt.isFile - function which checks if given path is a file
 * @returns {string} - full path of the executable on win32 if it is found, otherwise given cmd as it is
 */
export const resolveExecutable = (cmd, { platform = process.platform, env = process.env, isFile = (p)=>{ return fs.statSync(p, { throwIfNoEntry: false })?.isFile() === true; } } = {})=>{
  if (platform !== "win32" || /[\\/]/.test(cmd)) {
    return cmd;
  }
  const dirs = (env.Path ?? env.PATH ?? "").split(";").filter(Boolean);
  const names = path.win32.extname(cmd) === "" ? [`${cmd}.exe`] : [cmd];
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path.win32.join(dir, name);
      if (isFile(candidate)) {
        return candidate;
      }
    }
  }
  debug(`${cmd} not found in PATH`);
  return cmd;
};

export const rePwPrompt = /password:/;
export const rePhPrompt = /Enter passphrase for key/;
export const reNewHostPrompt = /Are you sure you want to continue connecting/;
export const reRemoteHostIdentificationHasChanged = /WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED! /;

const ajv = new Ajv({
  allErrors: true,
  coerceTypes: true,
  useDefaults: "empty",
  logger: {
    log: debug,
    warn: debug,
    error: debug
  }
});
ajvKeywords(ajv, "transform");

//never validate password and passphrase value to avoid security insident
const hostInfoSchema = {
  type: "object",
  properties: {
    host: { type: "string", pattern: "\\S+", transform: ["trim"] },
    user: { type: "string", pattern: "\\S+", transform: ["trim"] },
    port: { type: "number", minimum: 0, maximum: 65535 },
    keyFile: { type: "string", pattern: "\\S+", transform: ["trim"] },
    noStrictHostKeyChecking: { type: "boolean" },
    ControlPersist: { type: "number", minimum: 0, default: 180 },
    ConnectTimeout: { type: "number", minimum: 0 },
    ControlPersistDir: { type: "string", pattern: "\\S+", transform: ["trim"] },
    useControlMaster: { type: "boolean" },
    maxRetry: { type: "number", minimum: 0, default: 3 },
    retryDuration: { type: "number", minimum: 0, default: 1000 },
    retryableExitCodes: {
      type: "array",
      items: { type: "integer" }
    },
    replaceRetryableExitCodes: { type: "boolean" },
    rcfile: { type: "string", pattern: "\\S+", transform: ["trim"] },
    prependCmd: { type: "string", pattern: "\\S+", transform: ["trim"] },
    sshOpt: {
      type: "array",
      minItems: 1,
      items: { type: "string", pattern: "\\S+", transform: ["trim"] }
    },
    useAgent: { type: "boolean" },
    identityAgent: { type: "string", pattern: String.raw`\S+`, transform: ["trim"] },
    agentKeyTTL: { type: "number", minimum: 1 }
  },
  required: ["host"]
};

const stringOptions = [
  "user",
  "keyFile",
  "ControlPersistDir",
  "identityAgent"
];
const numberOptions = [
  "ControlPersist",
  "ConnectTimeout",
  "maxRetry",
  "retryDuration",
  "agentKeyTTL"
];

const validate = ajv.compile(hostInfoSchema);

//CSI sequence, OSC sequence (terminated by BEL or ST) and the other two-character escape sequences
//eslint-disable-next-line no-control-regex
const reTerminalSequences = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\^_]/g;

/**
 * remove terminal control sequences from output of a pty
 * ConPTY on Windows redraws the screen, so they surround the real output
 * @param {string} str - output of a pty
 * @returns {string} - str without control sequences
 */
export const stripTerminalSequences = (str)=>{
  return str.replace(reTerminalSequences, "");
};

//a process which ends within this time with one of the failures below did not get started
const START_FAILURE_WINDOW_MS = 5000;
//NTSTATUS error codes (0xC0000000 - 0xFFFFFFFF), e.g. 0xC0000142 (STATUS_DLL_INIT_FAILED)
const NTSTATUS_ERROR = 0xC0000000;

/**
 * check if a process was not able to start, as seen with MSYS2 rsync.exe in a ConPTY right after its start:
 * it ends within a few seconds
 * - without any exit code (node-pty emits exit when the socket is closed, before the exit code is known),
 * - with an exit code of NTSTATUS error (0xC0000142 etc.), or
 * - rsync with exit code 1 and no output (a usual error of rsync always has a message)
 * only Windows is checked: it has never been seen on the other platforms.
 * @param {object} arg - arguments
 * @param {string} arg.cmd - command name or path of the executable
 * @param {number | undefined} arg.exitCode - exit code which node-pty reported
 * @param {number | undefined} arg.signal - signal which node-pty reported
 * @param {number} arg.elapsedMs - time from the spawn to the exit
 * @param {string} arg.output - output of the process
 * @param {string} arg.platform - platform name (for tests)
 * @returns {boolean} - true if the process failed to start
 */
export const isStartFailure = ({ cmd, exitCode, signal, elapsedMs, output, platform = process.platform })=>{
  if (platform !== "win32" || exitCode === 0 || signal > 0 || elapsedMs >= START_FAILURE_WINDOW_MS) {
    return false;
  }
  if (typeof exitCode !== "number") {
    return true;
  }
  if (exitCode >>> 0 >= NTSTATUS_ERROR) {
    return true;
  }
  return exitCode === 1
    && /^rsync(?:\.exe)?$/i.test(path.win32.basename(cmd))
    && stripTerminalSequences(output).trim() === "";
};

/**
 * bridge function to functions which need string
 * control sequences are removed on win32, and func is not called if nothing is left
 * @param {Function} func - function
 * @param {data} data - binary data which can be converted to string
 * @param {string} platform - platform name (for tests)
 */
export const buff2String = (func, data, platform = process.platform)=>{
  let str = data.toString();
  if (platform === "win32") {
    str = stripTerminalSequences(str);
    if (str === "") {
      return;
    }
  }
  func(str.replace(/\r\n/g, EOL));
};

/**
 * check if given hostInfo object is OK
 * @param {object} hostInfo - host information object defined in index.js
 */
export const sanityCheck = (hostInfo)=>{
  debug("sanityCheck called", hostInfo);

  //keep password, passphrase, and masterPty before validate.
  //these properties can have a iellegal value as JSON data
  //so we keep them before ajv validation and put them back

  const { password, passphrase, masterPty } = hostInfo;
  validate(hostInfo);

  if (validate !== null && Array.isArray(validate.errors)) {
    for (const e of validate.errors) {
      debug("validation error:", e);
      const prop = e.instancePath.replace(/^\//, "");
      if (e.keyword === "required" && e.params.missingProperty === "host") {
        throw new Error("host is required");
      }
      if (prop === "host") {
        if (hostInfo.host === "") {
          throw new Error("empty host is not allowed");
        }
        const err = new Error("invalid host specified");
        err.hostInfo = hostInfo;
        err.validationError = e;
        throw err;
      }
      if (prop.startsWith("sshOpt")) {
        debug("remove empty member of sshOpt");
        hostInfo.sshOpt = hostInfo.sshOpt.filter((opt)=>{
          return opt !== "";
        });
        continue;
      } else if (stringOptions.includes(prop) && hostInfo[prop] === "") {
        debug("remove empty string option", prop, hostInfo[prop]);
        delete hostInfo[prop];
        continue;
      } else if (numberOptions.includes(prop) && ["minimum", "maximum"].includes(e.keyword)) {
        debug("remove out of range number option", prop, hostInfo[prop]);
        delete hostInfo[prop];
        continue;
      } else {
        const err = new Error(`invalid ${prop} specified ${hostInfo[prop]}`);
        err.hostInfo = hostInfo;
        err.validationError = e;
        throw err;
      }
    }
  }
  if (typeof hostInfo.identityAgent === "string" && /\s/.test(hostInfo.identityAgent)) {
    const err = new Error(`invalid identityAgent specified ${hostInfo.identityAgent}`);
    err.hostInfo = hostInfo;
    throw err;
  }
  if (["string", "function"].includes(typeof password)) {
    hostInfo.password = password;
  }
  if (["string", "function"].includes(typeof passphrase)) {
    hostInfo.passphrase = passphrase;
  }
  if (typeof masterPty !== "undefined") {
    hostInfo.masterPty = masterPty;
  }
  return hostInfo;
};

/**
 * check if the password and the passphrase can not change between the prompts of ssh
 * @param {object} hostInfo - host information object defined in index.js
 * @returns {boolean} - true if at least one of them is a string and none of them is a function
 */
function hasFixedSecret(hostInfo) {
  const secrets = [hostInfo.password, hostInfo.passphrase];
  return secrets.some((e)=>{
    return typeof e === "string";
  }) && !secrets.some((e)=>{
    return typeof e === "function";
  });
}

function getControlPersistDir(hostInfo) {
  for (const candidate of [hostInfo.ControlPersistDir, process.env.SSH_CONTROL_PERSIST_DIR]) {
    if (typeof candidate === "string") {
      const stat = fs.statSync(candidate, { throwIfNoEntry: false });
      if (stat?.isDirectory()) {
        return candidate;
      }
    }
  }
  return "~/.ssh";
}

/**
 * check if the ssh master connection (ControlMaster) should be used
 * @param {object} hostInfo - host information object defined in index.js
 * @returns {boolean} - hostInfo.useControlMaster if it is set, otherwise false on win32 (its ssh clients can not do it) and true elsewhere
 */
export const isControlMasterEnabled = (hostInfo)=>{
  if (typeof hostInfo.useControlMaster === "boolean") {
    return hostInfo.useControlMaster;
  }
  return process.platform !== "win32";
};

/**
 * ssh options which keep ssh.exe from using the console input of its pty.
 * On Windows, ssh.exe sometimes (about 0.6 % of the starts) stops during its start-up when its stdin is the
 * console input of a ConPTY, and never exits. With stdin from NUL (-n) it never stopped in 1500 starts.
 * -n is only for ssh processes which are started through a pty and need no stdin (not for "ssh -e" of rsync,
 * which talks the rsync protocol through stdin, and not for the interactive "expect" session).
 * Password and passphrase prompts are read from the console, so they still work with -n.
 * @param {string} [platform] - process.platform
 * @returns {string[]} - ["-n"] on win32, otherwise an empty array
 */
export const getNoStdinOption = (platform = process.platform)=>{
  return platform === "win32" ? ["-n"] : [];
};

/**
 * return ssh option with some hard corded options
 * @param {object} hostInfo - host information object defined in index.js
 * @param {boolean} withoutDestination - return except for hostname
 */
export const getSshOption = (hostInfo, withoutDestination)=>{
  debug("getSshOption called");
  const args = [];

  if (!withoutDestination) {
    args.push(hostInfo.host);
  }
  if (typeof hostInfo.sshopt === "string") {
    args.push(hostInfo.sshopt);
  }
  if (typeof hostInfo.user === "string") {
    args.push("-l");
    args.push(hostInfo.user);
  } else if (typeof hostInfo.username === "string") {
    args.push("-l");
    args.push(hostInfo.username);
  } else if (typeof hostInfo.loginname === "string") {
    args.push("-l");
    args.push(hostInfo.loginname);
  }
  if (typeof hostInfo.port === "string" || Number.isInteger(hostInfo.port)) {
    args.push("-p");
    args.push(hostInfo.port);
  }
  if (typeof hostInfo.keyFile === "string") {
    try {
      const stats = fs.statSync(hostInfo.keyFile);
      if (stats.isFile()) {
        args.push("-i");
        args.push(hostInfo.keyFile);
      } else {
        debug(`specified keyFile(${hostInfo.keyFile}) is not file. so it is ignored`);
      }
    } catch (e) {
      if (e.code !== "ENOENT") {
        throw e;
      }
      debug(`specified keyFile(${hostInfo.keyFile}) not found and ignored`);
    }
  }

  if (hostInfo.noStrictHostKeyChecking) {
    args.push("-oStrictHostKeyChecking=no");
  }
  
  //Enable SSH agent forwarding if keyFile is set (indicates we're using key-based auth)
  if (hostInfo.keyFile) {
    args.push("-A");
  }

  //route auth through a wrapper-managed or caller-supplied ssh-agent when one is in play
  const agentSock = hostInfo.managedAgentSock || hostInfo.identityAgent;
  if (typeof agentSock === "string" && agentSock !== "") {
    args.push(`-oIdentityAgent=${agentSock}`);
  }

  if (isControlMasterEnabled(hostInfo)) {
    const controlPersist = Number.isInteger(hostInfo.ControlPersist) && hostInfo.ControlPersist >= 0 ? hostInfo.ControlPersist : "180";
    const controlPersistDir = getControlPersistDir(hostInfo);
    args.push("-oControlMaster=auto");
    args.push(`-oControlPath=${controlPersistDir}/scw-%C`);
    args.push(`-oControlPersist=${controlPersist}`);
  }

  if (Number.isInteger(hostInfo.ConnectTimeout) && hostInfo.ConnectTimeout > 0) {
    args.push(`-oConnectTimeout=${hostInfo.ConnectTimeout}`);
  }
  //ssh asks three times by default. If the secret is a fixed string, asking again with the same string is
  //of no use. A function can give another secret each time, so it keeps the default.
  if (hasFixedSecret(hostInfo)) {
    args.push("-oNumberOfPasswordPrompts=1");
  }
  if (Array.isArray(hostInfo.sshOpt)) {
    args.push(...hostInfo.sshOpt.filter((e)=>{
      return typeof e === "string";
    }));
  }

  return args;
};

export const isArrayOfString = (target)=>{
  if (!Array.isArray(target)) {
    return false;
  }
  return !target.some((e)=>{
    //target has non string member
    return typeof e !== "string";
  });
};

export const isArrayOfInteger = (target)=>{
  if (!Array.isArray(target)) {
    return false;
  }
  return !target.some((e)=>{
    //target has non integer member
    return !Number.isInteger(e);
  });
};

/**
 * resolve which rsync exit codes should be treated as retryable for a single send/recv call
 * @param {object} hostInfo - hostinfo object
 * @param {number[]} methodCodes - retryableExitCodes argument passed directly to send/recv (highest priority)
 * @param {boolean} methodReplace - replaceRetryableExitCodes argument passed directly to send/recv
 * @returns {number[]} - exit codes which should be treated as retryable
 *
 * precedence: method-level argument (if given) fully supersedes hostInfo-level settings.
 * at whichever level is used, replace=false (default) merges with acceptableRsyncRetrunCodes,
 * replace=true uses the given codes verbatim (so [] disables exit-code-based retry entirely).
 */
export const resolveRetryableExitCodes = (hostInfo, methodCodes, methodReplace)=>{
  if (methodCodes != null) {
    return methodReplace ? methodCodes : [...acceptableRsyncRetrunCodes, ...methodCodes];
  }
  if (hostInfo.retryableExitCodes != null) {
    return hostInfo.replaceRetryableExitCodes
      ? hostInfo.retryableExitCodes
      : [...acceptableRsyncRetrunCodes, ...hostInfo.retryableExitCodes];
  }
  return acceptableRsyncRetrunCodes;
};

/**
 * log and send message to pty
 * @param {object} pty - pty object which message will be send to
 * @param {string} message - message
 * @param {Function} logger - logging function
 * @param {string} label - where this function is called
 */
export const sendPty = async (pty, message, logger, label)=>{
  logger(`${label}: ${message}`);
  pty.write(message);
};

/**
 * release what node-pty (ConPTY) leaves behind when a pty has exited (win32 only).
 *
 * node-pty never frees these two resources of a pty, neither when the child exits nor in kill():
 * - the write end of the console input pipe. The headless conhost.exe of the pty stays alive as long as it is open,
 *   so every pty leaks one conhost.exe until the node process ends.
 * - the worker thread which drains the console output pipe (ConoutConnection). It is stopped by dispose(),
 *   which only kill() calls. Every pty leaks a thread and its V8 isolate (about 10 MB).
 * After about 1600 ptys the system runs out of resources
 * (rsync.exe fails with 0xC000012D / 0xC0000142, node dies with "Out of memory" or "Cannot launch conpty").
 * kill() is not used because it forks a node process per call and may send process.kill() to a recycled PID.
 * dispose() waits one second for the remaining output before it stops the worker.
 * This touches private fields of node-pty; it does nothing for fields which are not there.
 * @param {object} pty - pty object returned by node-pty spawn()
 * @param {string} [platform] - platform name (injectable for tests)
 */
export const releasePty = (pty, platform = process.platform)=>{
  if (platform !== "win32") {
    return;
  }
  const inSocket = pty?._agent?._inSocket;
  if (inSocket && !inSocket.destroyed && typeof inSocket.destroy === "function") {
    inSocket.destroy();
  }
  const conout = pty?._agent?._conoutSocketWorker;
  if (conout && typeof conout.dispose === "function") {
    conout.dispose();
  }
};

/**
 * set watch dog timer
 * @param {number} timeout - timeout (in sec.)
 * @param {string} label - used in both timeout and aborted message
 * @param {Function} cb - call back function which will be called after timeout
 * @returns {AbortController} - ac to stop watch dog timer
 */
export const watchDogTimer = (timeout, label, cb)=>{
  const ac = new AbortController();
  const signal = ac.signal;
  setTimeoutPromise(timeout * 1000, "neverUsedValue", { signal })
    .then(()=>{
      debug(`can not finish ${label} within ${timeout} sec`);
      return typeof cb === "function" ? cb() : true;
    })
    .catch((err)=>{
      if (err.name === "AbortError") {
        debug(`timeout was aborted because ${label} has finished or canceled`);
      } else {
        throw err;
      }
    });
  return ac;
};
