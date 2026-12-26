# Security Policy

## Supported Versions

Only the latest `0.1.x` minor release line receives security patches and advisories:

| Version | Supported |
| --- | --- |
| `0.1.x` | :white_check_mark: Supported |
| `< 0.1.0` | :x: Unsupported |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues or pull requests.

Instead, submit a private report via GitHub Security Advisories:

- **Private Advisory URL**: https://github.com/kim40404/remake-anything/security/advisories/new

### What to Include

- Affected `remake-anything` version, Node.js runtime version, operating system, and `ffmpeg` version.
- Minimal reproduction command, MCP JSON-RPC payload, or synthetic input file demonstrating the issue.
- Potential impact assessment (e.g., argument injection, path traversal, denial of service).

### Response SLA

- **Initial Acknowledgment**: Within **48 hours** of submission.
- **Triage & Remediation Plan**: Within **5 business days**.
- **Coordinated Disclosure**: Once a fix is verified and published to npm, we will publish a GitHub Security Advisory crediting the reporter (unless anonymity is requested).

## Security Design Architecture

- **Zero Runtime npm Dependencies**: `remake-anything` relies exclusively on built-in Node.js modules (`node:child_process`, `node:fs`, `node:path`, `node:readline/promises`) to eliminate third-party npm supply-chain attack surface.
- **Shell-Free Subprocess Execution**: `ffmpeg` and `ffprobe` are invoked strictly via `child_process.execFile` with explicit argument arrays (`shell: false`), preventing shell command injection on user-supplied file paths.
- **100% Local Processing**: No video frames, audio tracks, or telemetry ever leave the local machine.
