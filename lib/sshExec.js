import crypto from "crypto";
import { setTimeout as setTimeoutPromise } from "timers/promises";
import Debug from "debug";
import { sendPty, sshCmd, getSshOption, getNoStdinOption, isControlMasterEnabled, sanityCheck, watchDogTimer, rePwPrompt, rePhPrompt } from "./util.js";
import { fork, createMasterPty, endMasterShell, sshLoginCallback } from "./fork.js";
import { shouldUseAgent, ensureAgentForHost } from "./agent.js";
import { makeSshError, makeMasterCommand, extractSshOutput, isFatalOutput } from "./sshError.js";

const debug = Debug("sshClientWrapper:debug:sshExec");
const debugVerbose = Debug("sshClientWrapper:verbose:sshExec");
const debugSendMasterPty = Debug("sshClientWrapper:insecure:sshExec:masterPty");

/**
 * @typedef Integer {number} - integer number
 */

/**
 * Execute command on remote host.
 * @param {object} hostInfo - hostinfo object
 * @param {string} cmd - Cmdline which will be executed on remote host.
 * @param {number} timeout - timeout (in sec.)
 * @param {Function} outputCallback - Callback routine for stdout and stderr.
 * @param {string} rcfile - rcfile path which will be sourced before executing actual command
 * @param {string} prependCmd - command string which will be executed before executing actual command
 * @returns {Integer} - return value of cmd
 */
export async function sshExec(hostInfo, cmd, timeout, outputCallback, rcfile, prependCmd) {
  debug("sshExec called");
  await connect(hostInfo);
  debug("exec", cmd, "on remote server");
  const args = getSshOption(hostInfo, false);
  args.push(...getNoStdinOption());
  if (rcfile) {
    args.push(`. ${rcfile};`);
  } else if (hostInfo.rcfile) {
    args.push(`. ${hostInfo.rcfile};`);
  }
  if (prependCmd) {
    args.push(`${prependCmd};`);
  } else if (hostInfo.prependCmd) {
    args.push(`${hostInfo.prependCmd};`);
  }

  args.push(cmd);
  debugVerbose(`exec: ${sshCmd} ${args.join(" ")}`);

  try {
    const rt = await retryWrapper(fork.bind(null, hostInfo, sshCmd, args, timeout, outputCallback), hostInfo);
    return rt;
  } catch (e) {
    if (typeof e.rt === "undefined") {
      throw e;
    }
    if (e.rt === 126) {
      debug(`${cmd} got Permission deny error but ignored`);
    }
    if (e.rt === 127) {
      debug(`${cmd} not found but ignored`);
    }
    return e.rt;
  }
}

export async function expect(hostInfo, cmd, expects, timeout) {
  debug("expect called");
  await connect(hostInfo);
  debugVerbose("exec", cmd, "on remote server with", expects);
  const args = getSshOption(hostInfo, false);
  const compiledExpects = expects.map((e)=>{
    return {
      reExpect: new RegExp(e.expect),
      send: e.send,
      keep: e.keep
    };
  });
  const reExpect = hostInfo.prompt ? new RegExp(hostInfo.prompt) : /[$#>] /;
  compiledExpects.unshift({ reExpect, send: cmd });
  compiledExpects.push({ reExpect, send: "exit" });

  try {
    const rt = await fork(hostInfo, sshCmd, args, timeout, null, [], compiledExpects);
    return rt;
  } catch (e) {
    if (typeof e.rt === "undefined") {
      throw e;
    }
    if (e.rt === 126) {
      debug(`${cmd} got Permission deny error but ignored`);
    }
    if (e.rt === 127) {
      debug(`${cmd} not found but ignored`);
    }
    return e.rt;
  }
}

/**
 * Check if you can connect to sepecified server
 * @param {object} hostInfo - hostinfo object
 * @param {Integer} timeout - timeout in secconds
 */
export async function canConnect(hostInfo, timeout) {
  debug("canConnect called");
  sanityCheck(hostInfo);

  //login must be tried again even if the host has been verified before (the credentials may have changed)
  delete hostInfo._connectionVerified;
  await connect(hostInfo, timeout);
  await disconnect(hostInfo);
  //if connection fail, Error is throwed.
  //so, if we reach here, connection must be succeeded
  return true;
}

/**
 * check if master session exists or not
 * @param {object} hostInfo - hostinfo object
 * @returns {boolean} - true if master session exists
 */
async function existsMaster(hostInfo, argTimeout) {
  debugVerbose("existsMaster called");
  //-O must be in front of the host name: after a word which is not an option (e.g. in sshOpt),
  //ssh would take it as a part of the remote command
  const args = ["-Ocheck", ...getSshOption(hostInfo), ...getNoStdinOption()];

  let output = "";
  const cb = (e)=>{
    output += e;
  };

  const timeout = argTimeout || hostInfo.ConnectTimeout || 60;
  debug(`check master session: ${sshCmd} ${args.join(" ")}`);

  try {
    await fork(hostInfo, sshCmd, args, timeout, cb);
  } catch (err) {
    if (err.code === "TIMEEXPIRE") {
      return false;
    }
    if (err.rt !== 255) {
      debug("check master session failed", err);
      throw err;
    }
    //only the exit code 0 tells that the master answered. The reason of 255 does not matter here:
    //if ssh can not work at all, the following connection tells why
    debug("no master session:", output);
    return false;
  }
  return true;
}

/**
 * check once that the host can be logged in to, for the case that no master connection is used
 * @param {object} hostInfo - hostinfo object
 * @param {number} timeout - timeout (in sec.)
 */
async function verifyConnection(hostInfo, timeout) {
  if (hostInfo._connectionVerified) {
    return;
  }
  const args = getSshOption(hostInfo);
  args.push(...getNoStdinOption());
  args.push(`echo ${crypto.randomUUID()}`);

  let output = "";
  const cb = (e)=>{
    output += e;
  };
  debug(`verify connection: ${sshCmd} ${args.join(" ")}`);

  try {
    await fork(hostInfo, sshCmd, args, timeout, cb);
  } catch (e) {
    if (e.code === "TIMEEXPIRE") {
      const err = makeSshError(output, hostInfo);
      err.message = `can not connect within ${timeout} sec`;
      err.code = "TIMEEXPIRE";
      throw err;
    }
    //an error which is neither the exit of ssh nor made from its output (e.g. thrown by a password callback) is passed as it is
    if (e.rt === undefined && !e.retryable) {
      e.output = output;
      throw e;
    }
    const err = makeSshError(output, hostInfo);
    if (e.retryable) {
      //fork() has stopped ssh by itself (kex_exchange_identification)
      err.message = e.message;
      err.retryable = true;
    } else {
      err.rt = e.rt;
    }
    throw err;
  }
  debug(`connected to ${hostInfo.host}`);
  hostInfo._connectionVerified = true;
}

//master connections which are being made, per hostInfo object
const connectingMasters = new WeakMap();

/**
 * create master ssh connection
 * if the master connection is not used, only check that the host can be logged in to
 * @param {object} hostInfo - hostinfo object
 */
export async function connect(hostInfo, timeout = 60) {
  debug("connect called");

  if (shouldUseAgent(hostInfo)) {
    try {
      await ensureAgentForHost(hostInfo);
    } catch (e) {
      if (e.code === "BAD_PASSPHRASE") {
        throw e;
      }
      debug("agent setup failed; falling back to legacy pty auth", e);
      delete hostInfo.managedAgentSock;
      delete hostInfo._agentEnsuredAt;
    }
  } else {
    delete hostInfo.managedAgentSock;
    delete hostInfo._agentEnsuredAt;
  }

  if (!isControlMasterEnabled(hostInfo)) {
    return verifyConnection(hostInfo, timeout);
  }

  //calls made at the same time for one hostInfo share the connection which is being made (with the timeout of the first one).
  //Otherwise each of them would replace the master pty of the one before
  let connecting = connectingMasters.get(hostInfo);
  if (!connecting) {
    connecting = connectMaster(hostInfo, timeout).finally(()=>{
      connectingMasters.delete(hostInfo);
    });
    connectingMasters.set(hostInfo, connecting);
  }
  return connecting;
}

/**
 * create the master connection unless there is one
 * @param {object} hostInfo - hostinfo object
 * @param {number} timeout - timeout (in sec.)
 */
async function connectMaster(hostInfo, timeout) {
  if (await existsMaster(hostInfo, timeout)) {
    debugVerbose("master connection exists");
    return;
  }

  debug(`create master pty for ${hostInfo.host}`);
  createMasterPty(hostInfo, debugSendMasterPty);
  //this connection deals only with its own pty. hostInfo.masterPty can be released or replaced at any time
  const pty = hostInfo.masterPty;
  //the output which arrives after the result of the connection is known must be ignored
  let over = false;

  debug(`create master ssh session to ${hostInfo.host}`);
  const { line, okMark, failMark } = makeMasterCommand(sshCmd, getSshOption(hostInfo), crypto.randomUUID(), crypto.randomUUID());

  let ac = null;
  let output = "";
  const p = new Promise((resolve, reject)=>{
    const failure = ()=>{
      return makeSshError(extractSshOutput(output, failMark), hostInfo);
    };
    ac = watchDogTimer(timeout, "make connection", ()=>{
      const err = failure();
      err.message = `can not connect within ${timeout} sec`;
      err.code = "TIMEEXPIRE";
      reject(err);
    });

    let done = false;
    pty.onData((data)=>{
      if (done || over) {
        //safeguard
        return;
      }
      const chunk = data.toString();
      output = `${output}${chunk}`.slice(-65536);
      debugVerbose(chunk);

      if (output.includes(okMark)) {
        debug("test done. call exit on remotehost");
        done = true;
        resolve();
      } else if (isFatalOutput(chunk)) {
        reject(failure());
      } else if (output.includes(failMark)) {
        done = true;
        //let the handler below reject first if it knows better (e.g. the host key has been changed)
        setImmediate(()=>{
          reject(failure());
        });
      }
    });
    pty.onData((data)=>{
      if (over) {
        return;
      }
      const output = data.toString();

      if (shouldUseAgent(hostInfo) && (rePwPrompt.test(output) || rePhPrompt.test(output))) {
        if (typeof hostInfo.reauthRequired === "function") {
          try {
            hostInfo.reauthRequired();
          } catch {
            //a consumer hook must never break the connection
          }
        }
        if (hostInfo.password == null && hostInfo.passphrase == null) {
          const err = new Error("agent authentication failed and no secret is available for fallback");
          err.code = "REAUTH_REQUIRED";
          reject(err);
          return;
        }
      }
      sshLoginCallback(output, pty, hostInfo.password, hostInfo.passphrase, debugSendMasterPty)
        .catch(reject);
    });
    //the shell never exits by itself. It has been killed, e.g. by disconnect(), or it has crashed
    pty.onExit((e)=>{
      debug("master pty exit", e);
      if (output.includes(okMark)) {
        resolve();
        return;
      }
      const err = failure();
      if (!output.includes(failMark)) {
        err.message = "the shell of the master connection has exited before the login succeeded";
        err.code = "PTY_EXITED";
      }
      reject(err);
    });
  });

  try {
    await sendPty(pty, line, debugSendMasterPty, 190);
    await p;
    debug(`connected to ${hostInfo.host}`);
  } catch (e) {
    //the pty of a failed connection must not be left behind. It keeps the process alive.
    debug(`failed to connect to ${hostInfo.host}, kill master pty`);
    endMasterShell(pty);
    if (hostInfo.masterPty === pty) {
      hostInfo.masterPty = null;
    }
    throw e;
  } finally {
    over = true;
    if (ac !== null) {
      ac.abort();
    }
  }
}

/**
 * remove master session
 * @param {object} hostInfo - hostinfo object
 */
export async function disconnect(hostInfo) {
  debug("disconnect called");

  if (!isControlMasterEnabled(hostInfo)) {
    debug(`disconnect: master connection is not used for ${hostInfo.host}`);
    delete hostInfo._connectionVerified;
    return;
  }

  try {
    if (await existsMaster(hostInfo)) {
      //-O in front of the host name, for the same reason as in existsMaster()
      const args = ["-Oexit", ...getSshOption(hostInfo), ...getNoStdinOption()];

      let output = "";
      const cb = (e)=>{
        output += e;
      };
      try {
        debug(`disconnect: ${sshCmd} ${args.join(" ")}`);
        await fork(hostInfo, sshCmd, args, 0, cb);
        debug(`disconnected from ${hostInfo.host}`);
      } catch (err) {
        //the master is already gone
        const gone = err.rt === 255 || /Control socket connect.*: No such file or directory/.test(output);
        if (!gone) {
          throw err;
        }
      }
    } else {
      debug(`disconnect: master session to ${hostInfo.host} does not exist`);
    }
  } finally {
    //the pty must be released even if the master is already gone. It keeps the process alive.
    if (hostInfo.masterPty) {
      debug("exit masterPty");
      endMasterShell(hostInfo.masterPty);
      hostInfo.masterPty = null;
    }
  }
}

/**
 * retry fork() if it throw retryable error
 * @param {Function} func - function to be wrapped
 * @param {object} hostInfo - hostinfo object
 * @param {Integer} argMaxRetry - max retry number
 * @param {Integer} argDuration - time to wait before retring
 * @returns {Integer} - return value of func
 */
export async function retryWrapper(func, hostInfo, argMaxRetry, argDuration) {
  const maxRetry = argMaxRetry || hostInfo.maxRetry || 3;
  const duration = argDuration || hostInfo.retryDuration || 1000;
  if (maxRetry === 1) {
    return func();
  }
  let retryCount = 0;
  for (;;) {
    let rt;
    try {
      rt = await func();
      return rt;
    } catch (e) {
      if (!e.retryable) {
        debug("unretryable error occurred!");
        throw e;
      }
      if (retryCount > maxRetry) {
        debug(`max retry count exceeded: ${retryCount}`);
        e.retryCount = retryCount;
        e.maxRetryCount = maxRetry;
        throw e;
      }
      retryCount++;
      debug(`retryable error occurred ${e.message}`);
      debug(`retrying: ${retryCount} times`);
      await setTimeoutPromise(duration, true);
    }
  }
}
