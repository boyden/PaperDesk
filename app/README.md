# PaperDesk application

Project entry and Git workflow: [../README.md](../README.md).

Run commands in this directory:

```sh
./setup.command
python3 run.py start
python3 run.py status
python3 scripts/qa/run_qa.py smoke
```

Maintained product and interaction documents are in [../docs/](../docs/).
Personal data remains in `data/` and is excluded from Git. Dependencies,
`dist/`, and `web/public/pdfjs/` are generated locally. Historical QA output
is written directly to repository `archive/qa/runs/`, created when needed.

Do not store credentials, private papers, screenshots or run reports in source
folders. Add a small synthetic test fixture only when it is needed by a test.
