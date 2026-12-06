[![npm version](https://badge.fury.io/js/ssh-client-wrapper.svg)](https://badge.fury.io/js/ssh-client-wrapper)
[![Known Vulnerabilities](https://snyk.io/test/github/so5/ssh-client-wrapper/badge.svg)](https://snyk.io/test/github/so5/ssh-client-wrapper)
[![Coverage Status](https://coveralls.io/repos/github/so5/ssh-client-wrapper/badge.svg?branch=main)](https://coveralls.io/github/so5/ssh-client-wrapper?branch=main)
[![Maintainability Rating](https://sonarcloud.io/api/project_badges/measure?project=so5_ssh-client-wrapper&metric=sqale_rating)](https://sonarcloud.io/summary/new_code?id=so5_ssh-client-wrapper)
# ssh-client-wrapper
open ssh client wrapper library for nodejs

## Installation
```bash
npm install ssh-client-wrapper
```

## Usage
Here is a simple example of how to use `ssh-client-wrapper` to execute a command on a remote server.

```javascript
import SshClientWrapper from 'ssh-client-wrapper';

const hostInfo = {
  host: 'remote.server.com',
  port: 22,
  user: 'username',
  password: 'password'
};

const ssh = new SshClientWrapper(hostInfo);

async function run() {
  try {
    await ssh.canConnect();
    console.log('Connection successful!');

    const { output, rt } = await ssh.execAndGetOutput('ls -l /home');
    if (rt === 0) {
      console.log('Directory listing:');
      output.forEach(line => console.log(line));
    } else {
      console.error('Error executing command');
    }
  } catch (err) {
    console.error('Connection or command failed:', err);
  } finally {
    ssh.disconnect();
  }
}

run();
```

## API Guide

### `new SshClientWrapper(hostInfo)`
Creates a new SSH client instance.

*   `hostInfo` (Object): Connection details for the remote host.
    *   `host` (string): The hostname or IP address of the server.
    *   `user` (string): The username for authentication.
    *   `port` (number, optional): The port number. Defaults to 22.
    *   `password` (string | Function, optional): The password for authentication, or a function that returns the password. See [Wrong password](#wrong-password).
    *   `keyFile` (string, optional): The path to the private key file for key-based authentication.
    *   `passphrase` (string | Function, optional): The passphrase for the private key, or a function that returns it.
    *   `noStrictHostKeyChecking` (boolean, optional): If `true`, bypasses strict host key checking.
    *   `maxRetry` (number, optional): Max number of retries for a retryable error. Defaults to `3`.
    *   `retryDuration` (number, optional): Time (msec) to wait between each retry. Defaults to `1000`.
    *   `retryableExitCodes` (number[], optional): Additional rsync exit codes to treat as retryable for `.send()`/`.recv()`. See [Retry behavior for `.send()` / `.recv()`](#retry-behavior-for-send--recv) below.
    *   `replaceRetryableExitCodes` (boolean, optional): If `true`, `retryableExitCodes` replaces the built-in retryable exit code list instead of adding to it.
    *   `useControlMaster` (boolean, optional): Keep an ssh master connection (`ControlMaster`) and share it between the ssh/rsync calls. Defaults to `true`, but to `false` on Windows because its ssh clients can not do it. If `false`, every call logs in by itself (use the ssh-agent to avoid answering prompts every time), and `ControlPersist` and `ControlPersistDir` are ignored.
    *   `useAgent` (boolean, optional): Authenticate key-based hosts through an ssh-agent instead of replaying the passphrase on every connection. Defaults to `true` when `keyFile` is set. Set `false` to force the legacy behavior. See [SSH agent authentication](#ssh-agent-authentication) below.
    *   `identityAgent` (string, optional): Path to an existing ssh-agent socket to authenticate through (emitted as `-oIdentityAgent`). When set, the wrapper uses that agent as-is and manages nothing.
    *   `agentKeyTTL` (number, optional): Lifetime in seconds applied to keys the wrapper adds to an agent (`ssh-add -t`). Defaults to `3600`.
    *   And more... see `lib/index.js` for all available options.

### `.exec(cmd, [timeout], [outputCallback], [rcfile], [prependCmd])`
Executes a command on the remote host.

*   Returns: `Promise<number>` - The return code of the command.

### `.execAndGetOutput(cmd, [timeout], [rcfile], [prependCmd])`
Executes a command and returns its standard output.

*   Returns: `Promise<{output: string[], rt: number}>` - An object containing the output as an array of strings and the return code.

### `.ls(target, [lsOpt], [timeout])`
Executes the `ls` command on the remote host.

*   Returns: `Promise<string[]>` - The output of the `ls` command as an array of strings.

### `.expect(cmd, expects, [timeout])`
Executes a command and interacts with it, similar to the `expect` tool.

*   Returns: `Promise<number>` - The return code of the command.

### `.send(src, dst, [opt], [timeout], [retryableExitCodes], [replaceRetryableExitCodes])`
Uploads files or directories to the remote host using `rsync`.

*   `src` (string[]): An array of local paths to send.
*   `dst` (string): The remote destination path.
*   `retryableExitCodes` (number[], optional): Per-call override of retryable rsync exit codes for this call only (takes precedence over `hostInfo.retryableExitCodes`). See [Retry behavior for `.send()` / `.recv()`](#retry-behavior-for-send--recv).
*   `replaceRetryableExitCodes` (boolean, optional): If `true`, `retryableExitCodes` replaces the built-in default instead of adding to it. Defaults to `false`.
*   Returns: `Promise<void>`

### `.recv(src, dst, [opt], [timeout], [retryableExitCodes], [replaceRetryableExitCodes])`
Downloads files or directories from the remote host using `rsync`.

*   `src` (string[]): An array of remote paths to receive.
*   `dst` (string): The local destination path.
*   `retryableExitCodes` (number[], optional): Per-call override of retryable rsync exit codes for this call only (takes precedence over `hostInfo.retryableExitCodes`). See [Retry behavior for `.send()` / `.recv()`](#retry-behavior-for-send--recv).
*   `replaceRetryableExitCodes` (boolean, optional): If `true`, `retryableExitCodes` replaces the built-in default instead of adding to it. Defaults to `false`.
*   Returns: `Promise<void>`

### rsync on Windows

On Windows, `.send()` / `.recv()` work with the `rsync.exe` of MSYS2 (or Cygwin) found in `PATH`. The wrapper detects it by `msys-2.0.dll` (or `cygwin1.dll`) next to `rsync.exe` and then:

*   uses the `ssh.exe` next to `rsync.exe` for the rsync transport (it does not work with the OpenSSH of Windows or Git for Windows),
*   converts local paths and file paths in the ssh options (`D:\dir` -> `/d/dir`),
*   passes `-F <profile>\.ssh\config` and `-oUserKnownHostsFile=<profile>\.ssh\known_hosts` explicitly (the ssh of MSYS2 takes its home from the MSYS2 user database, not from the Windows profile). Give your own `-F` or `UserKnownHostsFile` in `sshOpt` to override.

Limitations on Windows:

*   `~` and relative `Include` paths in the ssh config are **not resolved** for the ssh run by rsync (they are resolved against the MSYS2 home, not the Windows profile), although they work for the ssh run by the wrapper itself. `Include` ignores a missing file silently, so use absolute paths (e.g. `C:/Users/you/.ssh/conf.d/*`) in the config, or put the setting in the config file directly.
*   The ssh-agent of Windows (named pipe) cannot be used by the ssh of MSYS2.

### Remote paths of `.send()` / `.recv()`

A remote path (`dst` of `.send()`, `src` of `.recv()`) is interpreted by the login shell of the remote host, whatever the version or the implementation of the local `rsync` is:

*   `~`, environment variables (`$HOME/work`), braces (`dir/{a,b}`; the remote shell must support them, e.g. bash), quotes (`'dir/a b'`) and backslash escapes (`dir/a\ b`) are expanded.
*   A space which is neither quoted nor escaped separates two paths.
*   Wildcards (`*`, `?`, `[...]`) are expanded by the remote side as usual.
*   The destination of `.send()` must be expanded to exactly one path. Its directory is created if it does not exist.

A path that consists only of letters, digits and `_ @ % + = : , . / -` and wildcards needs no expansion and costs no extra round trip. Otherwise the expansion is done by one extra command over the existing connection.

### Retry behavior for `.send()` / `.recv()`

`.send()` and `.recv()` automatically retry (up to `hostInfo.maxRetry` times, default `3`, waiting `hostInfo.retryDuration` msec between attempts, default `1000`) when:

*   the underlying `rsync` process exits with one of the built-in retryable exit codes: `10, 11, 12, 13, 14` (I/O and protocol errors that are commonly transient), or
*   the SSH connection fails with a transient `kex_exchange_identification` error.

If your environment sees other rsync exit codes that should also be retried (for example on a shared HPC filesystem where a "partial transfer" exit code can occur while output files are still being flushed), you can add to or replace the retryable list without changing the library's default, at two levels:

*   **Per instance**, via `hostInfo.retryableExitCodes` / `hostInfo.replaceRetryableExitCodes` — applies to every `.send()`/`.recv()` call made through that `SshClientWrapper`.
*   **Per call**, via the trailing `retryableExitCodes` / `replaceRetryableExitCodes` arguments on `.send()`/`.recv()` — applies only to that call, and fully overrides the instance-level setting if provided.

By default (`replaceRetryableExitCodes: false`), `retryableExitCodes` is **added** to the built-in list — the common case, since it doesn't require knowing or repeating the built-in codes. Set `replaceRetryableExitCodes: true` to use `retryableExitCodes` verbatim instead (pass `[]` to disable exit-code-based retry entirely).

```javascript
// add exit codes 23 and 24 to the built-in retryable list, for every send/recv on this instance
const ssh = new SshClientWrapper({
  host: 'remote.server.com',
  user: 'username',
  password: 'password',
  retryableExitCodes: [23, 24]
});

// or, just for a single call:
await ssh.recv(['/remote/output/*'], './local-output', [], 0, [23, 24]);

// full replace: only retry on 23 for this call
await ssh.recv(['/remote/output/*'], './local-output', [], 0, [23], true);

// disable exit-code-based retry entirely for this call
await ssh.recv(['/remote/output/*'], './local-output', [], 0, [], true);
```

### `.remoteToRemoteCopy(src, dstHostInfo, dst, [opt], [timeout])`
Copies files or directories directly from this remote host to another remote host using `rsync` with SSH agent forwarding.

*   `src` (string[]): An array of file or directory paths on this (source) remote host.
*   `dstHostInfo` (Object): Destination host information (requires `host` property; optionally `user`, `port`, `noStrictHostKeyChecking`).
*   `dst` (string): Destination path on the destination remote host.
*   `opt` (string[], optional): Additional options for rsync (e.g., `["--exclude=*.log"]`).
*   `timeout` (number, optional): Timeout in seconds.
*   Returns: `Promise<void>`

**Note:** This method requires SSH agent forwarding to be enabled. Your SSH key must be loaded in the SSH agent on localhost, and the connection to the source host must forward the agent. No password or keyFile is needed for the source → destination connection as it uses the forwarded SSH agent.

**Example:**
```javascript
const srcHost = new SshClientWrapper({
  host: 'source.server.com',
  user: 'user1',
  keyFile: '/path/to/key'
});

const dstHostInfo = {
  host: 'destination.server.com',
  user: 'user2'
};

// Copy files directly from source to destination
await srcHost.remoteToRemoteCopy(
  ['/remote/path/file.txt', '/remote/path/dir/'],
  dstHostInfo,
  '/destination/path/',
  ['--exclude=*.tmp']
);
```

### `.canConnect([timeout])`
Checks if a connection to the remote host can be established.

*   Returns: `Promise<boolean>` - Resolves with `true` on success.

### Connection failures

Calls made at the same time with one wrapper object share the master connection which is being made, so ssh logs in once and all of them get the same result (the `timeout` of the first call applies).

If the login can not be done, the promise is rejected with an `Error` as soon as `ssh` gives up. `err.code` tells the cause, and `err.output` has what `ssh` said (the last 4096 characters). `host`, `user` and `port` tell which login failed.

| `err.code` | cause |
|---|---|
| `AUTH_FAILED` | the login is refused (`message` is `Permission denied`) |
| `CONNECTION_REFUSED` | nothing listens on the port |
| `HOST_UNREACHABLE` | no route to the host, or the network is unreachable |
| `HOST_NOT_FOUND` | the host name can not be resolved |
| `CONNECT_TIMEOUT` | the connection timed out (see `ConnectTimeout`) |
| `HOSTKEY_FAILED` | the host key verification failed |
| `BAD_PORT` | invalid port number |
| `CONTROL_SOCKET_FAILED` | the socket of the master connection can not be created |
| `TIMEEXPIRE` | `ssh` did not finish within `timeout` |
| `PTY_EXITED` | the shell which starts the master connection ended before the login succeeded (e.g. `disconnect()` was called meanwhile) |
| `SSH_FAILED` | any other failure; `message` is the last line which `ssh` said |

### rsync which did not start (Windows)

On Windows, `rsync.exe` rarely ends right after its start without doing anything (exit code 1 without any message, an exit code of NTSTATUS error such as `0xC0000142`, or no exit code at all). `send()` and `recv()` reject such a failure with `err.code` of `START_FAILED`; `err.rt` is the exit code. It is only reported, nothing is retried by the library. A usual error of rsync (a message, exit code 23 etc.) has no `err.code`.

### Wrong password

If the login is refused, the promise is rejected with an `Error` whose `message` is `Permission denied` and whose `code` is `AUTH_FAILED`. `host`, `user` and `port` tell which login failed.

*   `password` / `passphrase` given as a **string**: ssh is asked to try only once (`-oNumberOfPasswordPrompts=1`), because sending the same wrong string again can not succeed (and may lock the account). The promise is rejected at once.
*   `password` / `passphrase` given as a **function**: the function is called each time ssh asks (up to three times, the ssh default), so that it can ask the user again and return another value. If none of them is accepted the promise is rejected as above.

Whether to ask the user again after an `AUTH_FAILED` is up to the application.

### `.disconnect()`
Closes the master SSH connection to the remote host.

### `.dispose()`
Removes this host's key from the wrapper-managed (or caller-supplied) ssh-agent and then closes the master SSH connection. It does **not** kill the shared agent process, since other hosts or processes may still be using it. Safe to call repeatedly.

*   Returns: `Promise<void>`

### SSH agent authentication

When `keyFile` is set, key-based authentication goes through an **ssh-agent** by default (`useAgent: true`). The passphrase (if any) is consumed once to `ssh-add` the key; every subsequent connection and every master-connection rebuild after a `ControlPersist` expiry then authenticates non-interactively, so the wrapper never has to hold a replayable secret.

How the agent is chosen, per host, at connect time:

1.  If `identityAgent` is set, that socket is used as-is.
2.  Otherwise, if `SSH_AUTH_SOCK` is present in the environment, that agent is used (the key is `ssh-add`ed into it with a `-t` lifetime, so it does not linger there indefinitely).
3.  Otherwise, on POSIX, the wrapper spawns one shared `ssh-agent` per user, at a fixed socket under `$XDG_RUNTIME_DIR` / `/run/user/<uid>` / `/tmp` (overridable with `SSH_CLIENT_WRAPPER_AGENT_DIR`). It is reused by later runs and is not killed on exit; keys expire from it via `agentKeyTTL` (default 1 h).

If no agent can be used, or `ssh-add` fails, the wrapper silently falls back to the legacy behavior of answering the passphrase prompt on each connection. Set `useAgent: false` to force that path.

**Keyless / browser agents:** with no `keyFile`, set `identityAgent` to the socket of an already-populated agent (for example [`bssh-agent`](https://github.com/so5/browser-ssh-agent), which keeps the private key in a browser tab) and the wrapper will authenticate through it.

**Windows:** an already-running agent (the OpenSSH Authentication Agent service, or a supplied `identityAgent`) is used, but the wrapper never spawns one; without a reachable agent it falls back to the legacy path. The agent of Windows refuses keys with a lifetime, so `agentKeyTTL` is not applied there (the key stays in the agent until it is removed or the agent stops). Git for Windows' ssh/ssh-add can not use the Windows agent service; the wrapper then falls back to the legacy path.

## Running the tests

The tests are split into two groups:

| command | what runs | needs test hosts |
|---|---|---|
| `npm run test:unit` | `test/unit`: option building, validation, agent handling, ... | no |
| `npm run test:integration` | `test/integration`: real `ssh` and `rsync` against test hosts | yes |
| `npm run mocha` | both | yes |
| `npm test` | both, with coverage | yes |

`npm run test:unit` prints a reminder that **the integration tests were not run**. A green unit run does not say anything about ssh or rsync.

The integration tests check the test hosts first. If a required environment variable is missing, or a host can not be logged in, the whole run fails at once with a message that says what to check (it does not wait for timeouts of the tests).

### Test hosts

The easiest way is `./run_test_local.sh`. It starts two [`naoso5/test-sshd`](https://hub.docker.com/r/naoso5/test-sshd) containers with Docker Compose, installs a throw-away key, starts an ssh-agent, sets the variables below and runs `npm test`. (If you run it with a different `HOME`, keep the path short: the ssh-agent socket path is limited to about 100 characters.)

To use your own hosts, set these environment variables:

| variable | meaning |
|---|---|
| `TEST_HOST`, `TEST_PORT`, `TEST_USER` | the test host (required: `TEST_HOST`) |
| `TEST_PW` or `TEST_KEYFILE` | password or private key of the test user (an ssh-agent also works) |
| `TEST_HOST2`, `TEST_PORT2`, `TEST_USER2` | the second host used by `remoteToRemoteCopy`, **as seen from the first test host** (required: `TEST_HOST2`; `TEST_USER2` defaults to `TEST_USER`) |
| `TEST_HOST2_VERIFY`, `TEST_PORT2_VERIFY` | the same second host, **as seen from the machine which runs the tests** (default: `TEST_HOST2`, `TEST_PORT2`) |
| `TEST_KEEP_FILES` | if set, the files created on the test hosts are not removed |

The two ways to name the second host differ when the hosts are Docker containers: the first container reaches the second one by its container name (`testbed2:22`), while the test runner reaches it through a published port (`localhost:4101`).

The same tests run in GitHub Actions for Node.js 22/24 and for Debian (see `.github/workflows`). To run the Debian workflow locally, see the comment at the top of `run_test_debian.yml`.
