## [3.5.2](https://github.com/so5/ssh-client-wrapper/compare/v3.5.1...v3.5.2) (2026-12-25)


### Bug Fixes

* do not fail send()/recv() on a machine where rsync --version takes more than 3 sec ([#112](https://github.com/so5/ssh-client-wrapper/issues/112)) ([b6fa337](https://github.com/so5/ssh-client-wrapper/commit/b6fa337a5dd150b0af6c69987bab3512a8ddc6c2))

## [3.5.1](https://github.com/so5/ssh-client-wrapper/compare/v3.5.0...v3.5.1) (2026-12-08)


### Bug Fixes

* use node-pty 1.2.0-beta.19 for macOS, and run the unit tests on macOS ([#106](https://github.com/so5/ssh-client-wrapper/issues/106)) ([8c95fe5](https://github.com/so5/ssh-client-wrapper/commit/8c95fe5bae93bda21499ed70286779c0886c1696))

# [3.5.0](https://github.com/so5/ssh-client-wrapper/compare/v3.4.8...v3.5.0) (2026-12-08)


### Features

* report a rsync which failed to start on Windows as START_FAILED, and watch it ([#104](https://github.com/so5/ssh-client-wrapper/issues/104)) ([048b12b](https://github.com/so5/ssh-client-wrapper/commit/048b12b8b452c08836ea98b1af6cf9415e15027e))

## [3.4.8](https://github.com/so5/ssh-client-wrapper/compare/v3.4.7...v3.4.8) (2026-12-06)


### Bug Fixes

* answer the passphrase prompt of ssh-add ([#103](https://github.com/so5/ssh-client-wrapper/issues/103)) ([4d04505](https://github.com/so5/ssh-client-wrapper/commit/4d045050de169d659f80c370fe7d63026df0de3d)), closes [#83](https://github.com/so5/ssh-client-wrapper/issues/83)

## [3.4.7](https://github.com/so5/ssh-client-wrapper/compare/v3.4.6...v3.4.7) (2026-12-05)


### Bug Fixes

* do not take the exit of the master shell for a successful login ([#102](https://github.com/so5/ssh-client-wrapper/issues/102)) ([ac02fc2](https://github.com/so5/ssh-client-wrapper/commit/ac02fc222a95ef90be987ccf4f52d635d4827559))

## [3.4.6](https://github.com/so5/ssh-client-wrapper/compare/v3.4.5...v3.4.6) (2026-12-05)


### Bug Fixes

* never take a failed login for successful ([#101](https://github.com/so5/ssh-client-wrapper/issues/101)) ([676154a](https://github.com/so5/ssh-client-wrapper/commit/676154a74a483843e6b0af24dac84db4d53b0fac))

## [3.4.5](https://github.com/so5/ssh-client-wrapper/compare/v3.4.4...v3.4.5) (2026-12-05)


### Bug Fixes

* kill the shell of a failed master connection with SIGKILL ([#99](https://github.com/so5/ssh-client-wrapper/issues/99)) ([3061719](https://github.com/so5/ssh-client-wrapper/commit/30617196ceecddce438d75346c540f97e983932b))
* let a master connection deal only with its own pty, and end its shell for sure ([#100](https://github.com/so5/ssh-client-wrapper/issues/100)) ([a69e310](https://github.com/so5/ssh-client-wrapper/commit/a69e3108c561a1247ad3d36099c89aa7e9aba915)), closes [#76](https://github.com/so5/ssh-client-wrapper/issues/76)
* take the master connection for running only if ssh -Ocheck succeeds ([#98](https://github.com/so5/ssh-client-wrapper/issues/98)) ([588304f](https://github.com/so5/ssh-client-wrapper/commit/588304fadd13b147fcc3dbd875d9c44fd7a7027d))

## [3.4.4](https://github.com/so5/ssh-client-wrapper/compare/v3.4.3...v3.4.4) (2026-12-05)


### Bug Fixes

* report a failure of ssh at once, with its cause ([#97](https://github.com/so5/ssh-client-wrapper/issues/97)) ([9f36962](https://github.com/so5/ssh-client-wrapper/commit/9f369627352da0dabfdae5b2142ae91436adbe21))

## [3.4.3](https://github.com/so5/ssh-client-wrapper/compare/v3.4.2...v3.4.3) (2026-12-05)


### Bug Fixes

* dispose the conout worker thread of exited ptys on Windows ([#96](https://github.com/so5/ssh-client-wrapper/issues/96)) ([98b9286](https://github.com/so5/ssh-client-wrapper/commit/98b9286c1453609425279d868d8996e8eaa9cfc2))

## [3.4.2](https://github.com/so5/ssh-client-wrapper/compare/v3.4.1...v3.4.2) (2026-12-01)


### Bug Fixes

* close the console input pipe of exited ptys on Windows to release conhost.exe ([#95](https://github.com/so5/ssh-client-wrapper/issues/95)) ([1575d44](https://github.com/so5/ssh-client-wrapper/commit/1575d4434cd20ab228ddb4f6eca7864396302fe4))

## [3.4.1](https://github.com/so5/ssh-client-wrapper/compare/v3.4.0...v3.4.1) (2026-11-30)


### Bug Fixes

* start ssh.exe with -n on Windows to avoid a start-up stall ([#92](https://github.com/so5/ssh-client-wrapper/issues/92)) ([ad67a7f](https://github.com/so5/ssh-client-wrapper/commit/ad67a7fb4b024a111727790b08899d957941f597))

# [3.4.0](https://github.com/so5/ssh-client-wrapper/compare/v3.3.4...v3.4.0) (2026-11-17)


### Features

* use MSYS2/Cygwin rsync with its own ssh and converted paths on Windows ([#85](https://github.com/so5/ssh-client-wrapper/issues/85)) ([2f5a92a](https://github.com/so5/ssh-client-wrapper/commit/2f5a92aa668e3de1504961fe101467758d227392))

## [3.3.4](https://github.com/so5/ssh-client-wrapper/compare/v3.3.3...v3.3.4) (2026-11-13)


### Bug Fixes

* create the whole dst directory when receiving multiple sources ([#78](https://github.com/so5/ssh-client-wrapper/issues/78)) ([2455b3b](https://github.com/so5/ssh-client-wrapper/commit/2455b3bd03b6fefe5fe0f036eb8688379e804a76))

## [3.3.3](https://github.com/so5/ssh-client-wrapper/compare/v3.3.2...v3.3.3) (2026-11-12)


### Bug Fixes

* do not pass -t to ssh-add on Windows, whose agent refuses it ([#75](https://github.com/so5/ssh-client-wrapper/issues/75)) ([b552cc5](https://github.com/so5/ssh-client-wrapper/commit/b552cc56e21b41725381c61edc234435d5da2cd1)), closes [#71](https://github.com/so5/ssh-client-wrapper/issues/71)
* strip the terminal control sequences which ConPTY adds to the output ([#72](https://github.com/so5/ssh-client-wrapper/issues/72)) ([4ce405e](https://github.com/so5/ssh-client-wrapper/commit/4ce405e2537eb0a478ff411c0f8d2c067571b985)), closes [#68](https://github.com/so5/ssh-client-wrapper/issues/68)

## [3.3.2](https://github.com/so5/ssh-client-wrapper/compare/v3.3.1...v3.3.2) (2026-11-12)


### Bug Fixes

* canConnect must try the login again without the master connection ([#67](https://github.com/so5/ssh-client-wrapper/issues/67)) ([03c495a](https://github.com/so5/ssh-client-wrapper/commit/03c495a5b51280527646630edff117a1a1d549ae))

## [3.3.1](https://github.com/so5/ssh-client-wrapper/compare/v3.3.0...v3.3.1) (2026-11-12)


### Bug Fixes

* resolve the executable path before spawning it on Windows ([#66](https://github.com/so5/ssh-client-wrapper/issues/66)) ([b625c8a](https://github.com/so5/ssh-client-wrapper/commit/b625c8ac7d2c10de06f29ae982f59bcfbaae06c2)), closes [#65](https://github.com/so5/ssh-client-wrapper/issues/65)

# [3.3.0](https://github.com/so5/ssh-client-wrapper/compare/v3.2.0...v3.3.0) (2026-11-12)


### Features

* add useControlMaster option to run without the ssh master connection ([#64](https://github.com/so5/ssh-client-wrapper/issues/64)) ([e642866](https://github.com/so5/ssh-client-wrapper/commit/e64286638131788d29b61cbaa19d49b18f39ce42)), closes [#62](https://github.com/so5/ssh-client-wrapper/issues/62)

# [3.2.0](https://github.com/so5/ssh-client-wrapper/compare/v3.1.4...v3.2.0) (2026-11-12)


### Features

* use microsoft/node-pty instead of the unmaintained node-pty-prebuilt-multiarch ([#63](https://github.com/so5/ssh-client-wrapper/issues/63)) ([b0c8f95](https://github.com/so5/ssh-client-wrapper/commit/b0c8f955935efe25559467109e31b597379c22a4)), closes [#61](https://github.com/so5/ssh-client-wrapper/issues/61)

## [3.1.4](https://github.com/so5/ssh-client-wrapper/compare/v3.1.3...v3.1.4) (2026-10-25)


### Bug Fixes

* release the pty in disconnect() even if the master is gone ([2db5b7e](https://github.com/so5/ssh-client-wrapper/commit/2db5b7e0ce2984dde865ff180b2a086d6807f102))

## [3.1.3](https://github.com/so5/ssh-client-wrapper/compare/v3.1.2...v3.1.3) (2026-10-25)


### Bug Fixes

* fail at once on a wrong fixed password and report AUTH_FAILED ([10378ff](https://github.com/so5/ssh-client-wrapper/commit/10378ff3d2726e15f30901dd9af1db3fcdd24069))

## [3.1.2](https://github.com/so5/ssh-client-wrapper/compare/v3.1.1...v3.1.2) (2026-10-25)


### Bug Fixes

* expand remote paths in scw instead of relying on rsync --old-args ([cf5c654](https://github.com/so5/ssh-client-wrapper/commit/cf5c654c1c698a6e6a4aaacd24c4830b443c262a)), closes [#50](https://github.com/so5/ssh-client-wrapper/issues/50)

## [3.1.1](https://github.com/so5/ssh-client-wrapper/compare/v3.1.0...v3.1.1) (2026-10-22)


### Bug Fixes

* **rsync:** pass each recv source as its own host:path argument ([17883c9](https://github.com/so5/ssh-client-wrapper/commit/17883c918d266d88d3741334c9a1d2fd42ec60e4))

# [3.1.0](https://github.com/so5/ssh-client-wrapper/compare/v3.0.1...v3.1.0) (2026-10-14)


### Features

* shorten default ControlPath to <dir>/scw-%C ([#45](https://github.com/so5/ssh-client-wrapper/issues/45)) ([183b41f](https://github.com/so5/ssh-client-wrapper/commit/183b41fe11888f451d746328a1502a349af6390c))

## [3.0.1](https://github.com/so5/ssh-client-wrapper/compare/v3.0.0...v3.0.1) (2026-10-07)


### Bug Fixes

* **engines:** set Node requirement to >=20 ([#44](https://github.com/so5/ssh-client-wrapper/issues/44)) ([7030e42](https://github.com/so5/ssh-client-wrapper/commit/7030e426ce58601a578092403ac131f11f0f30e4))

# [3.0.0](https://github.com/so5/ssh-client-wrapper/compare/v2.17.1...v3.0.0) (2026-09-04)


### Features

* authenticate key-based hosts through an ssh-agent ([7ec2d57](https://github.com/so5/ssh-client-wrapper/commit/7ec2d57643eaf649cd80196bfe4ceed47735c76d))


### BREAKING CHANGES

* hosts configured with a keyFile now authenticate via
an ssh-agent by default. The passphrase callback is invoked once by
ssh-add rather than once per connection, and a per-user ssh-agent
process may be spawned and left running. Set hostInfo.useAgent = false
to restore the previous pty passphrase-replay behavior.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01PAC2AN9SHN1KYSt5b8G7zc

## [2.17.1](https://github.com/so5/ssh-client-wrapper/compare/v2.17.0...v2.17.1) (2026-07-20)


### Bug Fixes

* replace defunct Code Climate coverage reporting with Coveralls ([2598c54](https://github.com/so5/ssh-client-wrapper/commit/2598c54423dca3706a755a8a9e20e70c5bdd48e8))

# [2.17.0](https://github.com/so5/ssh-client-wrapper/compare/v2.16.0...v2.17.0) (2026-07-18)


### Bug Fixes

* fall back to package.json diff when dependabot update-type is null ([7f4cb14](https://github.com/so5/ssh-client-wrapper/commit/7f4cb14845d5f318c160e39d53be8b33b0989288))
* fall back to package.json diff when dependabot update-type is null ([632b4ec](https://github.com/so5/ssh-client-wrapper/commit/632b4ec9363564d246d7912a460812e4e5641d7a))
* match dependabot/snyk bot logins as reported by gh pr list --json ([b3555bb](https://github.com/so5/ssh-client-wrapper/commit/b3555bbbc78d8356d36688f05fd2e6f3f9055122))
* proactively update PR branch before enabling auto-merge ([a75be03](https://github.com/so5/ssh-client-wrapper/commit/a75be032e1929cc01fc02ed891650862e4eaef47))
* use admin PAT for release checkout so branch protection doesn't block it ([a8a5c5e](https://github.com/so5/ssh-client-wrapper/commit/a8a5c5e29b5ed31150722f64600ec6d810d93527))


### Features

* auto-approve and auto-merge patch/minor bot dependency PRs ([2c35c94](https://github.com/so5/ssh-client-wrapper/commit/2c35c94c0158591bc2c36395a68933de292874f7))
* include package/version details in Slack major-update notice ([e02df44](https://github.com/so5/ssh-client-wrapper/commit/e02df4404538435badbf828c343f8d275615afda))
* periodically unstick behind bot PRs with auto-merge enabled ([bdd055a](https://github.com/so5/ssh-client-wrapper/commit/bdd055a5be8f7ff47768477c675aeceae8f33640))

# [2.16.0](https://github.com/so5/ssh-client-wrapper/compare/v2.15.0...v2.16.0) (2026-07-18)


### Bug Fixes

* force single @semantic-release/npm version via overrides ([957f3a2](https://github.com/so5/ssh-client-wrapper/commit/957f3a2cd0fe5288f1c6d92c67ee1ba3864d91a7))
* pin npm upgrade to v11 in release workflow ([3d1e186](https://github.com/so5/ssh-client-wrapper/commit/3d1e18625d7f747164372548b9fe34a976e631e8))
* run semantic-release directly instead of via cycjimmy action ([3a14e44](https://github.com/so5/ssh-client-wrapper/commit/3a14e4406247937043eefe3e65736b29e77ea82b))


### Features

* make rsync retryable exit codes configurable for send/recv ([427d503](https://github.com/so5/ssh-client-wrapper/commit/427d503d936fb7d360c1e46acd99a29a6c6ec728))

# [2.15.0](https://github.com/so5/ssh-client-wrapper/compare/v2.14.0...v2.15.0) (2026-03-02)


### Bug Fixes

* package.json & package-lock.json to reduce vulnerabilities ([#31](https://github.com/so5/ssh-client-wrapper/issues/31)) ([2bbcc65](https://github.com/so5/ssh-client-wrapper/commit/2bbcc654e64edd3711ec0b43eb2eb9c7891632bf))


### Features

* enable remoteToRemoteCopy tests in GitHub Actions ([ae24386](https://github.com/so5/ssh-client-wrapper/commit/ae24386d823789f6a5acf352dcbac3d54f1aa6e7))
* remove keyFile prop before wrong password test ([b508b84](https://github.com/so5/ssh-client-wrapper/commit/b508b84edd7f6250f4e12b71190bfc56576eca81))

# [2.14.0](https://github.com/so5/ssh-client-wrapper/compare/v2.13.2...v2.14.0) (2025-11-06)


### Features

* Add TypeScript definitions and .npmignore ([#28](https://github.com/so5/ssh-client-wrapper/issues/28)) ([c65a9d0](https://github.com/so5/ssh-client-wrapper/commit/c65a9d04c3737614a488d6f4b12fe5f9a72da62d))

## [2.13.2](https://github.com/so5/ssh-client-wrapper/compare/v2.13.1...v2.13.2) (2025-11-04)


### Bug Fixes

* upgrade debug from 4.4.1 to 4.4.3 ([787706c](https://github.com/so5/ssh-client-wrapper/commit/787706ce2ee5f1144e1d5ccb2e11b06c498df0dd))

## [2.13.1](https://github.com/so5/ssh-client-wrapper/compare/v2.13.0...v2.13.1) (2025-08-20)


### Bug Fixes

* Update Code Climate workflow trigger ([7cf0a93](https://github.com/so5/ssh-client-wrapper/commit/7cf0a93913ceef762c267cb3a947c176479ce068))

# [2.13.0](https://github.com/so5/ssh-client-wrapper/compare/v2.12.4...v2.13.0) (2025-08-20)


### Bug Fixes

* upgrade debug from 4.4.0 to 4.4.1 ([35f966a](https://github.com/so5/ssh-client-wrapper/commit/35f966a7212d6bb9677964688bb94ae06f869ada))


### Features

* Improve DX and automate releases ([805f2ea](https://github.com/so5/ssh-client-wrapper/commit/805f2ea7756f6ad61238a4a21d86575a17e748d9))
* Rewrite in ESM ([c5a95c1](https://github.com/so5/ssh-client-wrapper/commit/c5a95c18401e7b373249d3707609f2a9576f7400))
* Rewrite in ESM ([71ed6f5](https://github.com/so5/ssh-client-wrapper/commit/71ed6f56af43cac1471cbf4a4ed3016f7e55ab4d))
