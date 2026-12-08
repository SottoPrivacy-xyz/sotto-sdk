# Third-party code

`@sottoprivacy/sdk` is MIT licensed (see LICENSE). It builds on this work:

- **Tornado Nova** (https://github.com/tornadocash/tornado-nova), MIT. The vault circuit (`artifacts/vault.json`) and the
  transaction builder are built on its JoinSplit transaction logic. Sotto's modifications are not audited yet.
- **noir-lang/poseidon** v0.4.0, Apache-2.0 (https://www.apache.org/licenses/LICENSE-2.0): compiled unmodified into the
  vault circuit.
- **Noir** and **Barretenberg** (Aztec) make the proofs. They and the other libraries are installed as npm dependencies under
  their own licenses; `package.json` lists them.
