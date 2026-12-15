# Contributing

Include a minimal transport response when changing the client. Test unknown Rooms, a stale revision and the successful case. Keep transport credentials out of the SDK.

Use a focused branch and synthetic data. Describe the user-visible behavior, the reproduction steps and the tests you ran. Include a regression test for a behavior change. Keep real installation details, recordings, logs and credentials out of the repository. Report sensitive issues privately to the maintainers.

Use Node.js 24. From the repository root run

```sh
npm test
npm run example
```


## Release process

Update `package.json` independently. Start with a reviewed change on `main`. Tests and packaging run on pull requests and pushes. A matching protected `vX.Y.Z` tag with a license file can create a draft release with SHA-256 checksums. Review the contents before publishing the draft. The package is private in npm and the workflow never publishes to a registry.
