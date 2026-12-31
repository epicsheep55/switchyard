# Working on Switchyard

Use Blood 0.0.28 and the matching skill. See [development](docs/development.md) for setup.
Run `blood guide` for language rules and `blood guide std` for typed signatures.

- Keep executable transition rules in Blood. The browser consumes reports and moves.
- Keep test oracles independent. When counts change, explain the difference before regenerating `docs/results.json`.
- Preserve offline operation and the bounded Wasm interface. Run `npm run verify:all` for a release, including Python and Chrome.
- Document model assumptions alongside changes to safety, progress or booking semantics.
