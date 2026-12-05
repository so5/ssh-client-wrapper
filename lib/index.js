import fs from "fs";
import path from "path";
import Debug from "debug";
import * as sshExecModule from "./sshExec.js";
import * as rsyncExecModule from "./rsyncExec.js";
import * as agentModule from "./agent.js";
import { isArrayOfString, isArrayOfInteger, sanityCheck } from "./util.js";

const debug = Debug("sshClientWrapper:debug:interface");
const debugVerbose = Debug("sshClientWrapper:verbose:interface");

/**
 * Integer means integer number but it is defined as Object for now
 * workaround for eslint-plugin-jsdoc's no-undefined-types rule bug.
 * @typedef {object} Integer
 * @property
 */

/**
 * host info object which contain all settings for 1 remote host
 * it will be (shallow) copied in constructor.
 * @param {object} hostInfo - option object
 * @param {string} hostInfo.host - destination
 * @param {string} hostInfo.user - login name
 * @param {number} hostInfo.port - port number
 * @param {string | Function} hostInfo.password - password or function which return password
 * @param {string | Function} hostInfo.passphrase - passphrase or function which return passphrase of private key
 * @param {string} hostInfo.keyFile - private key filename
 * @param {boolean} hostInfo.noStrictHostKeyChecking - bypass host key checking if true
 * @param {Integer} hostInfo.ControlPersist - how long keep master connection after last client connection has been closed (sec).
 * @param {boolean} hostInfo.useControlMaster - keep a master connection (ssh ControlMaster) and share it between ssh/rsync calls. default: true, but false on win32 because its ssh clients do not support it. If false, every call logs in by itself and ControlPersist and ControlPersistDir are ignored.
 * @param {Integer} hostInfo.ConnectTimeout - timeout used when connectiong to ths SSH server
 * @param {Integer} hostInfo.maxRetry - max number of retry
 * @param {Integer} hostInfo.retryDuration - duration time (msec) between each retry
 * @param {number[]} hostInfo.retryableExitCodes - rsync exit codes to treat as retryable for send/recv, in addition to the built-in default (unless hostInfo.replaceRetryableExitCodes is true)
 * @param {boolean} hostInfo.replaceRetryableExitCodes - if true, hostInfo.retryableExitCodes replaces the built-in default set of retryable rsync exit codes instead of merging with it
 * @param {string} hostInfo.rcfile - rcfile path which will be sourced before executing actual command
 * @param {string} hostInfo.prependCmd - command string which will be executed before executing actual command
 * @param {string[]} hostInfo.sshOpt - additional options for ssh
 * @param {boolean} hostInfo.useAgent - authenticate key-based hosts through an ssh-agent (default: true when keyFile is set). On win32 an already-running agent is used but none is spawned. Set false to force the legacy pty passphrase-replay path.
 * @param {string} hostInfo.identityAgent - path to an existing ssh-agent socket to use (emitted as -oIdentityAgent); the wrapper manages nothing when this is set
 * @param {Integer} hostInfo.agentKeyTTL - lifetime in seconds for keys added to the agent (ssh-add -t); default 3600
 * @param {Function} hostInfo.reauthRequired - called when a fresh master connection hits an auth prompt despite the agent (unused by current consumers)
 */

const logAndReject = (message)=>{
  debug(message);
  return Promise.reject(new Error(message));
};

const defaultDeps = { ...sshExecModule, ...rsyncExecModule, ...agentModule };

/**
 * Facade class.
 * @class
 */
class SshClientWrapper {
  constructor(hostInfo, deps = defaultDeps) {
    debug("constructor called for", hostInfo.host);
    debugVerbose("hostInfo=", hostInfo);
    this.hostInfo = { ...hostInfo };
    sanityCheck(this.hostInfo);
    this.hostInfo.masterPty = null;
    this.hostInfo.rsyncVersion = null;
    this.deps = deps;

    if (process.env.HOME) {
      try {
        fs.mkdirSync(path.resolve(process.env.HOME, ".ssh"));
      } catch (e) {
        if (e.code !== "EEXIST") {
          throw e;
        }
      }
    }
  }

  /**
   * Execute command on remote host.
   * @param {string} cmd - Cmdline which will be executed.
   * @param {Integer} timeout - timeout in secconds
   * @param { Function } outputCallback - call back routine for output
   * @param {string} rcfile - rcfile path which will be sourced before executing actual command
   * @param {string} prependCmd - command string which will be executed before executing actual command
   * @returns {Integer} - Return code of cmd.
   *
   * note rcfile and prependCmd override hostInfo.rcfile and hostInfo.prependCmd respectively
   */
  async exec(cmd, timeout = 0, outputCallback = null, rcfile = null, prependCmd = null) {
    debug("exec called", cmd);

    if (typeof cmd !== "string" || cmd === "") {
      return logAndReject("cmd must be string");
    }
    return this.deps.sshExec(this.hostInfo, cmd, timeout, outputCallback, rcfile, prependCmd);
  }

  /**
   * execute command on remote host and get output text
   * @param {string} cmd - Cmdline which will be executed.
   * @param {Integer} timeout - timeout in secconds
   * @param {string} rcfile - rcfile path which will be sourced before executing actual command
   * @param {string} prependCmd - command string which will be executed before executing actual command
   * @returns {object} - output test array (output) and return value of cmd (rt)
   */
  async execAndGetOutput(cmd, timeout = 0, rcfile = null, prependCmd = null) {
    debug("execAndGetOutput called", cmd);
    const outputArray = [];
    const cb = (data)=>{
      outputArray.push(data);
    };
    let rt = null;
    try {
      rt = await this.deps.sshExec(this.hostInfo, cmd, timeout, cb, rcfile, prependCmd);
    } catch (e) {
    //non-zero retrun should be allowed
      if (typeof e.rt === "undefined" || e.rt < 0) {
        throw e;
      }
    }
    const output = outputArray.length === 0
      ? []
      : outputArray
          .join("\n")
          .replace(/\n+/g, "\n")
          .replace(/\n$/, "")
          .split("\n");
    return { output, rt };
  }

  /**
   * execute ls command and return output
   * @param {string} target - file or directory path to watch
   * @param {string[]} lsOpt - optional arguments for ls
   * @param {Integer} timeout - timeout in secconds
   * @returns {string[]} - output from ls
   */
  async ls(target, lsOpt = [], timeout = 0) {
    debug("ls called", target, lsOpt);
    const { output, rt } = await this.execAndGetOutput(`ls ${lsOpt.join(" ")} ${target}`, timeout);
    return rt === 0 ? output : rt;
  }

  /**
   * execute series of comands like expect(3)
   * @param {string} cmd - Cmdline which will be executed.
   * @param {Array} expects - array of expect and send string pairs
   * @param {Integer} timeout - timeout in secconds
   * @returns {Integer} - Return code of cmd.
   */
  async expect(cmd, expects, timeout = 180) {
    debug("expect called", expects);
    return this.deps.expect(this.hostInfo, cmd, expects, timeout);
  }

  /**
   * Send file or directory and its child to server.
   * @param {string[]} src - File or directory name which to be recieve.
   * @param {string} dst - Destination path.
   * @param {string[]} opt - option for rsync
   * @param {Integer} timeout - timeout in secconds
   * @param {number[]} retryableExitCodes - rsync exit codes to treat as retryable for this call (overrides hostInfo.retryableExitCodes)
   * @param {boolean} replaceRetryableExitCodes - if true, retryableExitCodes replaces the default set instead of merging with it
   * @returns {Promise} - Resolved with undefined when file transfer is done.
   */
  async send(src, dst, opt = [], timeout = 0, retryableExitCodes = null, replaceRetryableExitCodes = false) {
    debug("send called", src, dst, opt);

    if (!isArrayOfString(src)) {
      return logAndReject("src must be array of string");
    }
    if (!src.some((e)=>{
      return e !== "";
    })) {
      return logAndReject("src must contain non-empty string");
    }
    if (typeof dst !== "string") {
      return logAndReject("dst must be string");
    }
    if (dst === "") {
      return logAndReject("dst must be non-empty string");
    }
    if (typeof opt !== "undefined" && !isArrayOfString(opt)) {
      return logAndReject("opt must be array of string");
    }
    if (retryableExitCodes !== null && !isArrayOfInteger(retryableExitCodes)) {
      return logAndReject("retryableExitCodes must be array of integer");
    }
    if (typeof replaceRetryableExitCodes !== "boolean") {
      return logAndReject("replaceRetryableExitCodes must be boolean");
    }
    return this.deps.send(this.hostInfo, src, dst, opt, timeout, retryableExitCodes, replaceRetryableExitCodes);
  }

  /**
   * Get file or directory and its child from server.
   * @param {string[]} src - File or directory name which to be recieve.
   * @param {string} dst - Destination path.
   * @param {string[]} opt - option for rsync
   * @param {Integer} timeout - timeout in secconds
   * @param {number[]} retryableExitCodes - rsync exit codes to treat as retryable for this call (overrides hostInfo.retryableExitCodes)
   * @param {boolean} replaceRetryableExitCodes - if true, retryableExitCodes replaces the default set instead of merging with it
   * @returns {Promise} - Resolved with undefined when file transfer is done.
   */
  async recv(src, dst, opt = [], timeout = 0, retryableExitCodes = null, replaceRetryableExitCodes = false) {
    debug("recv called", src, dst, opt);

    if (!isArrayOfString(src)) {
      return logAndReject("src must be array of string");
    }
    if (!src.some((e)=>{
      return e !== "";
    })) {
      return logAndReject("src must contain non-empty string");
    }
    if (typeof dst !== "string") {
      return logAndReject("dst must be string");
    }
    if (dst === "") {
      return logAndReject("dst must be non-empty string");
    }
    if (typeof opt !== "undefined" && !isArrayOfString(opt)) {
      return logAndReject("opt must be array of string");
    }
    if (retryableExitCodes !== null && !isArrayOfInteger(retryableExitCodes)) {
      return logAndReject("retryableExitCodes must be array of integer");
    }
    if (typeof replaceRetryableExitCodes !== "boolean") {
      return logAndReject("replaceRetryableExitCodes must be boolean");
    }
    return this.deps.recv(this.hostInfo, src, dst, opt, timeout, retryableExitCodes, replaceRetryableExitCodes);
  }

  /**
   * Check if you can connect to specified server.
   * @param {Integer} timeout - timeout in secconds
   * @returns {Promise} - Resolved with true on success, otherwise rejected with Error.
   */
  async canConnect(timeout = 60) {
    debug("canConnect called with timeout=", timeout);
    debugVerbose("hostInfo=", this.hostInfo);

    if (!Number.isInteger(timeout) || timeout <= 0) {
      return logAndReject("timeout must be positive integer");
    }
    return this.deps.canConnect(this.hostInfo, timeout);
  }

  /**
   * Copy files directly from this remote host to another remote host using SSH agent forwarding.
   * @param {string[]} src - File or directory paths on this (source) remote host.
   * @param {object} dstHostInfo - Destination host information (needs host and user properties).
   * @param {string} dst - Destination path on the destination remote host.
   * @param {string[]} opt - options for rsync
   * @param {Integer} timeout - timeout in seconds
   * @returns {Promise} - Resolved when file transfer is done.
   * 
   * Note: This requires SSH agent forwarding to be available.
   * The SSH agent on localhost must be forwarded to the source host,
   * and then forwarded again to the destination host.
   */
  async remoteToRemoteCopy(src, dstHostInfo, dst, opt = [], timeout = 0) {
    debug("remoteToRemoteCopy called", src, "to", dstHostInfo.host, dst);

    if (!isArrayOfString(src)) {
      return logAndReject("src must be array of string");
    }
    if (!src.some((e)=>{
      return e !== "";
    })) {
      return logAndReject("src must contain non-empty string");
    }
    if (typeof dstHostInfo !== "object" || !dstHostInfo.host) {
      return logAndReject("dstHostInfo must be object with host property");
    }
    if (typeof dst !== "string" || dst === "") {
      return logAndReject("dst must be non-empty string");
    }
    if (typeof opt !== "undefined" && !isArrayOfString(opt)) {
      return logAndReject("opt must be array of string");
    }
    return this.deps.remoteToRemoteCopy(this.hostInfo, src, dstHostInfo, dst, opt, timeout);
  }

  /**
   * Disconnect master session
   */
  async disconnect() {
    debug(`disconnect from ${this.hostInfo.host} called`);
    return this.deps.disconnect(this.hostInfo);
  }

  /**
   * Remove this host's key from the wrapper-managed / external agent and tear down the
   * master session. Does NOT kill the shared agent process (other hosts or processes may
   * be using it). Safe to call repeatedly. (Unused by current consumers.)
   * @returns {Promise<void>} - resolves when teardown is done
   */
  async dispose() {
    debug(`dispose for ${this.hostInfo.host} called`);
    if (this.hostInfo.managedAgentSock && this.hostInfo.keyFile) {
      await this.deps.removeKey(this.hostInfo.managedAgentSock, this.hostInfo.keyFile);
    }
    delete this.hostInfo.managedAgentSock;
    delete this.hostInfo._agentEnsuredAt;
    await this.deps.disconnect(this.hostInfo);
  }
}

export default SshClientWrapper;
