# Standalone test layout

The repository follows a small source/test split so the three standalone
integration projects share predictable locations:

```text
src/
  main/services/
    database/
    elasticsearch/
    kafka/
  test/
    config/
    examples/
    resources/
      config/
      suites/
      testData/
    specs/
      dbtests/
      elktests/
      kafkatests/
    support/
scripts/
docs/
logs/
```

`src/main/services` contains reusable service adapters. `src/test/config`
resolves local environment settings, while `src/test/resources` contains safe
configuration examples, suite mappings, and fixtures. Playwright specs live
under `src/test/specs`; scratch examples are kept outside the configured test
directory. Generated results go to `logs/test-results`; the HTML report stays
in the root `playwright-report` folder used by the existing CI workflows.

The suite aliases are listed in
[`suite-mapping.json`](../src/test/resources/suite-mapping.json), with each
suite's command and opt-in requirements in `src/test/resources/suites`.

Run an individual standalone suite with `npm run test:db`,
`npm run test:elk`, or `npm run test:kafka`. Set the service-specific
environment variables described in the root README and
[`elktests.md`](./elktests.md) before enabling live integration tests.
